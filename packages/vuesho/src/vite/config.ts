import { realpathSync } from "node:fs";
import path from "node:path";
import { exactRegex } from "@rolldown/pluginutils";
import {
  normalizePath,
  runnerImport,
  type Plugin,
  type PluginOption as VitePluginOption,
  type RunnableDevEnvironment,
  type UserConfig,
} from "vite";
import { readCollections, type CollectionCall } from "../content/collections";
import { collectFrontmatterFields, type FrontmatterFields } from "../content/schema";
import { COLLECTIONS_ID, RESOLVED_COLLECTIONS_ID } from "../content/vite";
import { joinExtensions, type JoinedExtension } from "../markdown/plugins";
import type { MarkdownOptions } from "../markdown/compile";
import { markdownPlugin } from "../markdown/site";
import { escapeRegExp } from "../routes/paths";
import { NITRO_RUNTIME } from "../server/generate";
import { listSources } from "../site/content";
import { getErrorDetail, VueshoError } from "../site/error";
import type { Site } from "../site/site";
import type { Source } from "../site/types";
import { OWN_MANIFEST } from "./deps";
import type { State } from "./state";
import {
  flatten,
  toBuiltPlugin,
  type AnyPlugin,
  type BuiltPlugin,
  type MarkdownExtension,
} from "../site/plugin";

export const CONFIG_FILES = ["ts", "mts", "js", "mjs"].map((ext) => `vuesho.config.${ext}`);

const CONFIG_ID = "virtual:vuesho/config";

const DEFAULT_CONFIG = `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";

// The sitemap and the RSS feed list full URLs, so they need \`site.baseUrl\` of \`.config()\`.
export default createSite(defineDocs().toSource()).plugins(
  recommendedPreset({ sitemap: false, rss: false }),
);
`;

export interface RunOptions {
  root: string;
  /** The `resolve` option of the site's Vite config, so its aliases apply. */
  resolve?: UserConfig["resolve"];
  noExternal?: string[];
}

export async function runModule<T = Record<string, unknown>>(
  { root, resolve, noExternal = [] }: RunOptions,
  id: string,
  plugin?: Plugin,
): Promise<{ module: T; dependencies: string[] }> {
  const bundled = resolve?.noExternal === true || [resolve?.noExternal ?? [], noExternal].flat();

  const { module, dependencies } = await runnerImport<T>(id, {
    root,
    // The top-level `resolve` is the default of the environment that the runner creates.
    resolve: { ...resolve, noExternal: bundled },
    logLevel: "error",
    plugins: plugin && [plugin],
  });

  return {
    module,
    dependencies: dependencies.map((file) => normalizePath(path.resolve(root, file))),
  };
}

/**
 * The run holds its inputs, so a change can tell whether it read the file, and a run started before a change never
 * overwrites the one after it.
 */
export function createRunCache<T extends { inputs: readonly string[] }>(run: () => Promise<T>) {
  type Run = { result: Promise<T>; inputs?: ReadonlySet<string> };
  let current: Run | undefined;

  return {
    get(): Promise<T> {
      if (current) return current.result;

      const own: Run = { result: run() };

      own.result.then(
        (done) => {
          own.inputs = new Set(done.inputs);
        },
        // A failed run, like one of a syntax error, runs again on the next read.
        () => {
          if (current === own) current = undefined;
        },
      );

      current = own;
      return own.result;
    },
    invalidate(file: string): boolean {
      if (!current || (current.inputs && !current.inputs.has(file))) return false;
      current = undefined;

      return true;
    },
  };
}

type Settled = { value: unknown } | { error: unknown };

export interface Evaluation {
  calls: CollectionCall[];
  plugins: AnyPlugin[];
  markdown: (Settled | undefined)[];
  vite: { plugin: string; settled: Settled }[];
  siteMarkdown?: MarkdownOptions;
  inputs: string[];
}

export interface PluginModule {
  plugin: string;
  module: string;
}

export interface BuildPlugins {
  built: BuiltPlugin[];
  themes: PluginModule[];
  /** Each stylesheet once, since the plugins of a package can name the same one. */
  stylesheets: PluginModule[];
  /** The components of the plugins by name, where a later plugin's wins, over those of `core:markdown`. */
  components: Map<string, PluginModule>;
  joinMarkdownExtensions(): Promise<JoinedExtension>;
  vite: { plugins: string[]; create(): VitePluginOption[] };
  pageData: string[];
  frontmatter: FrontmatterFields;
  nitro: { plugin: string; options: object }[];
  varies: string[];
  getSiteMarkdown(): MarkdownOptions | undefined;
}

const EVALUATE_ID = "virtual:vuesho/evaluate";
/** A module of Nitro's runtime, which only the server that Nitro builds has, so the run gets `undefined` from it. */
const SERVER_ONLY = "\0vuesho:server-only";

/**
 * The run sets the collector before the config runs, since code can't hold it: it reads the files with the schema of
 * the collection, an object that only the run has.
 */
const COLLECTOR_MODULE = `let collect;
export const setCollector = (own) => {
  collect = own;
};
export const getCollectionFiles = (...args) => collect(...args);
`;

// The files of Vuesho, which the run bundles but aren't the site's.
const OWN_FILES = `${normalizePath(path.dirname(OWN_MANIFEST))}/`;

const settle = async (run: () => unknown): Promise<Settled> => {
  try {
    return { value: await run() };
  } catch (error) {
    return { error };
  }
};

export function evaluateConfig(options: RunOptions & { config?: string; isDev: boolean }) {
  const { root, config } = options;
  const name = config ? normalizePath(path.relative(root, config)) : CONFIG_ID;
  // Vite names the config by its real path, and the default config by its virtual id.
  const id = config ? normalizePath(realpathSync(config)) : `\0${CONFIG_ID}`;

  // The config runs as written in Vite's module runner. It bundles `vuesho`, whose `vuesho/content` gives the
  // collections their files from `#vuesho/collections`, which the run serves.
  const evaluation = createRunCache(async (): Promise<Evaluation> => {
    const collector = createCollector();
    const serverOnly = new Set<string>();
    let evaluated: Omit<Evaluation, "calls" | "inputs"> | undefined;
    let failure: { error: unknown; line?: number; column?: number } | undefined;

    const { dependencies } = await runModule(
      { ...options, noExternal: [...(options.noExternal ?? []), "vuesho"] },
      EVALUATE_ID,
      {
        name: "vuesho:evaluate",
        enforce: "pre",
        resolveId(source) {
          if (source === EVALUATE_ID) return `\0${EVALUATE_ID}`;
          if (source === COLLECTIONS_ID) return RESOLVED_COLLECTIONS_ID;
          if (source === CONFIG_ID) return id;
          if (NITRO_RUNTIME.test(source)) {
            serverOnly.add(source);
            return `${SERVER_ONLY}?${new URLSearchParams({ id: source })}`;
          }
        },
        async load(source) {
          if (source === RESOLVED_COLLECTIONS_ID) return COLLECTOR_MODULE;
          if (source === id && !config) return DEFAULT_CONFIG;
          if (source.startsWith(`${SERVER_ONLY}?`)) return "export default undefined;\n";
          // A component, like one of `nav.title`, renders only on the server, which compiles it.
          if (source.endsWith(".vue"))
            return `export default { name: ${JSON.stringify(path.basename(source, ".vue"))} };\n`;
          if (source !== `\0${EVALUATE_ID}`) return;

          // `runnerImport()` runs the entry in a runnable environment, whose runner stays open while the entry loads, so
          // the plugins can import modules when the run calls their `markdown` and `vitePlugins`.
          const { runner } = this.environment as RunnableDevEnvironment;
          try {
            const collections = await runner.import<{ setCollector(collect: unknown): void }>(
              COLLECTIONS_ID,
            );
            collections.setCollector(collector.collect);
            const { default: site } = await runner.import<{ default?: Partial<Site> }>(CONFIG_ID);
            const input = site?.["~site"];
            if (!input) {
              throw new VueshoError(
                "the default export is not a site: export the site that `createSite()` creates, with its `.plugins()` and `.config()`.",
              );
            }

            // The plugins, flattened as the server flattens them (`createContext()` of `site/context.ts`).
            let sources: ReadonlyMap<string | undefined, Source> | undefined;
            const plugins = flatten(input.plugins, {
              getSources: () => (sources ??= new Map(listSources(input.content))),
            });
            evaluated = { plugins, markdown: [], vite: [], siteMarkdown: input.config.markdown };
            for (const plugin of plugins) {
              evaluated.markdown.push(plugin.markdown && (await settle(() => plugin.markdown!())));
              if (plugin.vitePlugins) {
                const settled = await settle(() => plugin.vitePlugins!());
                evaluated.vite.push({ plugin: plugin.name, settled });
              }
            }
          } catch (error) {
            // The runner maps a stack to the config when it is first read, only while it is open, since closing it
            // turns off Node's source maps (`enableSourceMapSupport()` of Vite's module runner). The outermost frame
            // in the config is where it ran what threw.
            const stack = error instanceof Error ? (error.stack ?? "") : "";
            const frame = [
              ...stack.matchAll(new RegExp(`${escapeRegExp(id)}:(\\d+):(\\d+)`, "g")),
            ].at(-1);
            failure = { error, line: frame && Number(frame[1]), column: frame && Number(frame[2]) };
          }

          return "export {};\n";
        },
      },
    ).catch((error: unknown) => {
      throw new VueshoError(`running it for the build failed: ${getErrorDetail(error)}`, {
        file: name,
        cause: error,
      });
    });

    if (failure) {
      const { error, line, column } = failure;
      const at = { file: name, line, column, cause: error };
      // An error of Vuesho, like one of a collection, names the problem, and lacks only where the config is.
      if (error instanceof VueshoError) {
        throw error.file === undefined
          ? new VueshoError(error.reason, { ...at, code: error.code })
          : error;
      }

      // A value of Nitro's runtime is `undefined` in the build, which fails as a `TypeError` where it is used.
      const imported = [...serverOnly];
      const nitro =
        error instanceof TypeError && imported.length > 0
          ? `. The config imports ${imported.map((each) => `"${each}"`).join(", ")}, of Nitro's runtime, which only the server that Nitro builds has, so the build gets \`undefined\` from it: import it in the hook that uses it, like \`await import("${imported[0]}")\``
          : "";
      throw new VueshoError(
        `running it for the build failed: ${getErrorDetail(error)}${nitro}`,
        at,
      );
    }

    const inputs = new Set<string>();
    for (const file of dependencies) {
      if (!file.includes("\0") && !file.startsWith(OWN_FILES)) inputs.add(file);
    }

    for (const file of collector.inputs) inputs.add(file);

    return { ...evaluated!, calls: collector.calls, inputs: [...inputs] };
  });
  const { createCollector, ...collections } = readCollections(
    { ...options, name },
    evaluation.get,
    async () => (await getBuildPlugins()).frontmatter,
  );

  const read = new WeakMap<Evaluation, BuildPlugins>();
  async function getBuildPlugins(): Promise<BuildPlugins> {
    const evaluated = await evaluation.get();
    const known = read.get(evaluated);
    if (known) return known;

    const { plugins } = evaluated;

    // The build resolves a module from the root, where a relative path would name another file.
    const checkModule = (plugin: AnyPlugin, key: string, module: unknown, example: string) => {
      if (typeof module !== "string" || /^\.\.?\//.test(module)) {
        throw new VueshoError(
          `\`${key}\` of the plugin "${plugin.name}" is ${JSON.stringify(module)}: give a package export, like "${example}", or a path from the root of the project that starts with "/".`,
        );
      }

      return { plugin: plugin.name, module };
    };

    const components = new Map<string, PluginModule>();
    const addComponents = (plugin: AnyPlugin) => {
      for (const [name, module] of Object.entries(plugin.components ?? {}))
        components.set(name, checkModule(plugin, `components.${name}`, module, "acme/components"));
    };

    const themes: PluginModule[] = [];
    const stylesheets = new Map<string, PluginModule>();
    const nitro: BuildPlugins["nitro"] = [];
    const pageData = new Set<string>();
    const varies = new Set<string>();

    addComponents(markdownPlugin());

    for (const plugin of plugins) {
      addComponents(plugin);
      if (plugin.theme !== undefined) {
        themes.push(checkModule(plugin, "theme", plugin.theme, "acme/theme"));
      }

      if (plugin.stylesheet !== undefined) {
        const stylesheet = checkModule(
          plugin,
          "stylesheet",
          plugin.stylesheet,
          "acme/css/acme.css",
        );
        if (!stylesheets.has(stylesheet.module)) stylesheets.set(stylesheet.module, stylesheet);
      }

      if (plugin.nitro) nitro.push({ plugin: plugin.name, options: plugin.nitro });
      for (const field of plugin.pageData ?? []) pageData.add(field);
      for (const header of plugin.middleware?.varies ?? []) varies.add(header);
    }

    let markdown: Promise<JoinedExtension> | undefined;

    const out: BuildPlugins = {
      built: plugins.map(toBuiltPlugin),
      themes,
      stylesheets: [...stylesheets.values()],
      // The built-ins of `core:markdown` are the base of the site's plugins.
      components,
      // What `markdown` of each plugin gave, joined once, and failing only where a page compiles with it.
      joinMarkdownExtensions() {
        markdown ??= (async () => {
          const each: (MarkdownExtension | undefined)[] = [];

          for (const settled of evaluated.markdown) {
            if (settled && "error" in settled) throw settled.error;
            each.push(settled?.value as MarkdownExtension | undefined);
          }

          return joinExtensions(each);
        })();
        return markdown;
      },
      vite: {
        plugins: evaluated.vite.map(({ plugin }) => plugin),
        create: () =>
          evaluated.vite.map(({ plugin, settled }) => {
            if ("error" in settled)
              throw new VueshoError(
                `\`vitePlugins\` of the plugin "${plugin}" failed: ${getErrorDetail(settled.error)}.`,
                { cause: settled.error },
              );
            return settled.value as VitePluginOption;
          }),
      },
      pageData: [...pageData],
      frontmatter: collectFrontmatterFields(plugins),
      nitro,
      varies: [...varies],
      getSiteMarkdown: () => evaluated.siteMarkdown,
    };

    read.set(evaluated, out);
    return out;
  }

  return {
    file: config,
    id,
    invalidate: evaluation.invalidate,
    listInputs: async () => (await evaluation.get()).inputs,
    getBuildPlugins,
    ...collections,
  };
}

export type EvaluatedConfig = ReturnType<typeof evaluateConfig>;

export function configModulePlugin({ getProject: use }: State): Plugin {
  const resolved = `\0${CONFIG_ID}`;
  return {
    name: "vuesho:config",
    enforce: "pre",
    resolveId: { filter: { id: exactRegex(CONFIG_ID) }, handler: () => resolved },
    load: {
      filter: { id: exactRegex(resolved) },
      handler() {
        const { file } = use().config;
        if (!file) return DEFAULT_CONFIG;

        return `export { default } from ${JSON.stringify(normalizePath(file))};\n`;
      },
    },
  };
}
