import { stat } from "node:fs/promises";
import path from "node:path";
import { normalizePath, transformWithOxc, type FSWatcher, type Plugin } from "vite";
import {
  createCompiler,
  MarkdownError,
  type GeneratedComponent,
  type MarkdownCompiler,
} from "../compile";
import { generateAppImport } from "../render";
import {
  compileComponent,
  createPageSubModules,
  toServerModule,
  hashStyleScope,
} from "./component";
import { toRootId, type State } from "../../vite/state";
import { createImageSizeReads, type ImageSizeReads, type RemoteImage } from "../remote-sizes";
import { mergeExtensions } from "../plugins";
import { createCache } from "../../site/cache";
import { PAGE_MODULE, readModuleId } from "../../content/module-id";
import { ifExists } from "../../site/file-path";

interface CompiledPage {
  source: string;
  environment: string;
  watched: string[];
  data?: string;
  remoteImages?: RemoteImage[];
  js?: string;
  component?: GeneratedComponent;
}

export function markdownPagesPlugins({
  options,
  getProject: use,
  components,
  slug,
}: State): Plugin[] {
  /**
   * One compiler per evaluation's extensions, object of options and slug function, since each holds its own parser and
   * highlighter.
   */
  const compilers = createCache<MarkdownCompiler>();
  /** The reads of the sizes of images of other sites, which every compiler of the project starts. */
  let imageSizes: ImageSizeReads | undefined;
  /** A build compiles each page in the browser's environment and the server's, but only once. */
  const compiled = new Map<string, CompiledPage>();
  /**
   * The folders that pages depend on, like one that a plugin lists, each with the files of its pages. Vite reads a file
   * given to `addWatchFile()` as an import, which a folder isn't, so the plugin keeps the folders itself.
   */
  const folders = new Map<string, Set<string>>();
  let watcher: FSWatcher | undefined;

  /**
   * Its scoped styles have the scope of `file`, where they are written: the page, or the file of an include.
   */
  async function compileComponentCode(
    { config }: { config: { root: string; consumer: string } },
    component: GeneratedComponent,
    id: string,
    file = id,
  ) {
    const module = toRootId(config.root, id);
    const { code, lang, shared } = compileComponent(component, {
      filename: file,
      id: hashStyleScope(toRootId(config.root, file)),
      module,
      ssr: config.consumer === "server",
      isProd: !use().isDev,
      compilerOptions: options.vue?.template?.compilerOptions,
    });

    const js = /tsx?$/.test(lang)
      ? (await transformWithOxc(code, file, { lang: "ts" })).code
      : code;

    return { js, shared };
  }

  const subModules = createPageSubModules(use, async (environment, component, id, file) => {
    const { js } = await compileComponentCode(environment, component, id, file);
    return js;
  });

  const markdown: Plugin = {
    name: "vuesho:markdown",
    enforce: "pre",
    configureServer(server) {
      watcher = server.watcher;
    },
    hotUpdate({ type, file, modules }) {
      if (type === "update") return;

      const updated = [...modules];

      for (const [folder, pages] of folders) {
        if (!file.startsWith(`${folder}/`)) continue;

        for (const page of pages) {
          const mod = this.environment.moduleGraph.getModuleById(page);
          if (mod) updated.push(mod);
        }
      }

      if (updated.length > modules.length) return updated;
    },
    transform: {
      // A virtual module whose id ends in `.md` is not a Markdown file
      // (https://rollupjs.org/plugin-development/#conventions).
      filter: { id: { include: PAGE_MODULE, exclude: /^\0/ } },
      async handler(source, id) {
        const { file } = readModuleId(id);

        try {
          const { name, config } = this.environment;
          const ssr = config.consumer === "server";
          const { isDev, root, config: evaluated } = use();
          const handed = compiled.get(id);
          let js: string;
          let data: string | undefined;
          let remoteImages: RemoteImage[] = [];

          if (handed && handed.environment !== name && handed.source === source) {
            compiled.delete(id);
            for (const watched of handed.watched) this.addWatchFile(watched);

            data = handed.data;
            remoteImages = handed.remoteImages ?? [];

            if (handed.js === undefined) {
              const own = await compileComponentCode(this.environment, handed.component!, id, file);
              js = own.js;
            } else {
              js = ssr ? toServerModule(handed.js, toRootId(config.root, id), true) : handed.js;
            }
          } else {
            // A page compiles with the options of its collection, or else of the site, and their slug module, so a
            // change of a file they ran compiles it again.
            const watched = [...(await evaluated.listInputs())];
            const [plugins, own] = await Promise.all([
              evaluated.getBuildPlugins(),
              evaluated.getPageOptions(id),
            ]);
            const markdown = own.markdown ?? plugins.getSiteMarkdown();
            const ownSlug = await slug.load(markdown?.slug);

            watched.push(...(ownSlug?.inputs ?? []));
            for (const input of watched) this.addWatchFile(input);

            const extension = await plugins.joinMarkdownExtensions();
            const compiler = compilers([extension, markdown, ownSlug?.slug, plugins.pageData], () =>
              // The plugins' extensions go before the options of the collection or of the site.
              createCompiler(mergeExtensions(extension, markdown), {
                slug: ownSlug?.slug,
                pageData: plugins.pageData,
                imageSizes: (imageSizes ??= createImageSizeReads({ keepFailed: !isDev })),
              }),
            );

            const out = await compiler({
              source,
              filePath: file,
              module: toRootId(config.root, id),
              components: await components.resolve(own.components),
              params: await evaluated.getParamNames(id),
              data: ssr || !isDev,
              templateOptions: options.vue?.template?.compilerOptions,
              publicDir: config.publicDir || undefined,
              // The keys of its links are the files they lead to, by their ids from the root, as pages name their
              // files.
              root: config.root,
              display: normalizePath(path.relative(root, file)),
            });

            // A file is watched as Vite watches a file of a module. A folder is kept with its pages, which a file added
            // to it or removed from it updates (`hotUpdate`), and is added to the watcher only outside the root, which
            // the dev server watches already, as Vite's `addWatchFile()` does for a file.
            for (const pages of folders.values()) pages.delete(id);

            const configRoot = normalizePath(config.root);

            for (const dependency of out.dependencies.keys()) {
              if (!(await ifExists(stat(dependency)))?.isDirectory()) {
                this.addWatchFile(dependency);
                watched.push(dependency);
                continue;
              }

              const folder = normalizePath(dependency);
              let pages = folders.get(folder);
              if (!pages) {
                pages = new Set();
                folders.set(folder, pages);
                if (watcher && folder !== configRoot && !folder.startsWith(`${configRoot}/`))
                  watcher.add(folder);
              }

              pages.add(id);
            }

            subModules.set(id, out.styles, out.includes, out.outputs, watched);

            const compiledComponent = await compileComponentCode(
              this.environment,
              out.component,
              id,
              file,
            );
            js = compiledComponent.js;
            data = out.data;
            remoteImages = out.remoteImages;

            if (!isDev) {
              const page: CompiledPage = { source, environment: name, watched, data, remoteImages };

              // The server's module of a shared component is the browser's with its registration.
              if (compiledComponent.shared && !ssr) page.js = js;
              // The AST of the template serves one compile, which transforms it, so the other environment parses it
              // again.
              else page.component = { ...out.component, ast: undefined };

              compiled.set(id, page);
            }
          }

          // In development, the page takes its update through Vite's HMR and the router, and an update it can't take
          // reloads. The update names the module of the page by its id from the root, as the body of the page does.
          let code = js;
          if (ssr) {
            // The server's module holds the sizes of the page's images of other sites, whose reads the compile started,
            // so a built server reads none, and a size that the page can't render without fails the build here.
            const sizes =
              remoteImages.length > 0 ? await imageSizes!.readAll(remoteImages) : undefined;
            code = `${js}\n${data}`;
            if (sizes) code += `\nexport const imageSizes = ${JSON.stringify(sizes)};\n`;
          } else if (isDev) {
            const moduleId = JSON.stringify(toRootId(config.root, id));

            code = `${js}
${generateAppImport({ applyPageHotUpdate: "_md_applyPageHotUpdate" })}
if (import.meta.hot) import.meta.hot.accept((mod) => (mod ? _md_applyPageHotUpdate(${moduleId}, mod) : import.meta.hot.invalidate()));
`;
          }

          // The module maps to no line of the page, since a map costs a fifth of the time of a build with
          // `build.sourcemap` and much of its memory. Rollup reads `map: null` as code that didn't move, which would
          // map the module line by line to the Markdown (https://rollupjs.org/plugin-development/#source-code-transformations).
          return { code, map: { mappings: "" } };
        } catch (error) {
          if (!(error instanceof MarkdownError)) throw error;

          const diagnostics = error.diagnostics.map((item) => ({
            ...item,
            file: normalizePath(path.relative(use().root, item.file)),
          }));
          const named = new MarkdownError(diagnostics);

          this.error({ message: named.message, id, loc: error.findLoc(file) });
        }
      },
    },
  };

  return [markdown, subModules.plugin];
}
