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
import {
  BUILD_MODULES,
  isServerBuild,
  toRootId,
  toValueModule,
  type State,
} from "../../vite/state";
import {
  createImageSizeReads,
  type ImageSizeReads,
  type RemoteImage,
  type SentSize,
} from "../remote-sizes";
import { getErrorDetail, VueshoError } from "../../site/error";
import { mergeExtensions } from "../plugins";
import { createCache } from "../../site/cache";
import { createQueue } from "../../site/queue";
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

async function createImageSizesModule(
  reads: ReadonlyMap<string, Promise<Record<string, SentSize>>>,
): Promise<string> {
  const sizes: Record<string, Record<string, SentSize>> = {};
  const failed: unknown[] = [];

  for (const [key, read] of reads) {
    try {
      sizes[key] = await read;
    } catch (error) {
      failed.push(error);
    }
  }

  if (failed.length > 1) throw new VueshoError(failed.map(getErrorDetail).join("\n"));
  if (failed[0]) throw failed[0];

  return toValueModule(sizes);
}

export function markdownPagesPlugins({
  options,
  getProject: use,
  components,
  slug,
  buildModules,
}: State): Plugin[] {
  const compilers = createCache<MarkdownCompiler>();
  let imageSizes: ImageSizeReads | undefined;
  const imageSizeReads = new Map<string, Promise<Record<string, SentSize>>>();
  // Compiles run on one thread. Every page at once raised the peak memory of the Vitest docs' build (`scripts/bench`)
  // from 1.37 GB to 1.56 GB in the same time, since a full garbage collection during the compiles found all of them
  // alive.
  const queueCompile = createQueue(4);
  const compiled = new Map<string, CompiledPage>();
  // Vite reads a file given to `addWatchFile()` as an import, which a folder isn't.
  const folders = new Map<string, Set<string>>();
  let watcher: FSWatcher | undefined;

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
    buildStart() {
      if (isServerBuild(this.environment, use())) imageSizeReads.clear();
    },
    buildEnd() {
      if (!isServerBuild(this.environment, use())) return;

      // The empty `catch()` keeps the failure from being reported as unhandled before page generation awaits the
      // module.
      const code = createImageSizesModule(imageSizeReads);
      code.catch(() => {});
      buildModules.set("image-sizes", code);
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
            ({ js, data, remoteImages } = await queueCompile(async () => {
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
              const compiler = compilers(
                [extension, markdown, ownSlug?.slug, plugins.pageData],
                () =>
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
                root: config.root,
                display: normalizePath(path.relative(root, file)),
              });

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
                  if (watcher && folder !== configRoot && !folder.startsWith(`${configRoot}/`)) {
                    watcher.add(folder);
                  }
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
              const { data, remoteImages } = out;

              if (!isDev) {
                const page: CompiledPage = {
                  source,
                  environment: name,
                  watched,
                  data,
                  remoteImages,
                };

                if (compiledComponent.shared && !ssr) page.js = compiledComponent.js;
                // A compile transforms the template's AST, so the other environment parses the template again.
                else page.component = { ...out.component, ast: undefined };

                compiled.set(id, page);
              }

              return { js: compiledComponent.js, data, remoteImages };
            }));
          }

          let code = js;
          if (ssr) {
            code = `${js}\n${data}`;

            if (remoteImages.length > 0) {
              const read = imageSizes!.readAll(remoteImages);
              const pageId = toRootId(config.root, id);

              if (isServerBuild(this.environment, use())) {
                read.catch(() => {});
                imageSizeReads.set(pageId, read);
                code += `\nimport _md_imageSizes from "${BUILD_MODULES}image-sizes";\nexport const imageSizes = _md_imageSizes[${JSON.stringify(pageId)}];\n`;
              } else {
                code += `\nexport const imageSizes = ${JSON.stringify(await read)};\n`;
              }
            }
          } else if (isDev) {
            const moduleId = JSON.stringify(toRootId(config.root, id));

            code = `${js}
${generateAppImport({ applyPageHotUpdate: "_md_applyPageHotUpdate" })}
if (import.meta.hot) import.meta.hot.accept((mod) => (mod ? _md_applyPageHotUpdate(${moduleId}, mod) : import.meta.hot.invalidate()));
`;
          }

          // A map costs a fifth of the time of a build with `build.sourcemap`. Rollup reads `map: null` as code that
          // didn't move (https://rollupjs.org/plugin-development/#source-code-transformations).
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
