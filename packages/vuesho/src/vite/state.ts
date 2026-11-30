import { stat } from "node:fs/promises";
import type { Options as VueOptions } from "@vitejs/plugin-vue";
import type { NitroOptions } from "nitro/types";
import path from "node:path";
import { normalizePath } from "vite";
import type { PageComponents, SlugModule } from "../markdown/vite/modules";
import type { SentSize } from "../markdown/remote-sizes";
import type { EvaluatedConfig, RunOptions } from "./config";
import { splitPath } from "../routes/paths";
import { ifExists } from "../site/file-path";

/** The `vuesho` command looks for the plugin of this name in a `vite.config`. */
export const PLUGIN_NAME = "vuesho";

/** The prefix of the virtual modules, whose resolved ids start with `\0`, as Vite's convention asks. */
export const PREFIX = "virtual:vuesho/";

/**
 * The prefix of the modules that the build gives its server once it knows them, by name, like
 * `virtual:vuesho/build/client-manifest`. The built server imports them as they are (`vite/nitro.ts`).
 */
export const BUILD_MODULES = `${PREFIX}build/`;

/** A module of the build whose default export is a value. */
export const toValueModule = (value: unknown) => `export default ${JSON.stringify(value)};\n`;

/**
 * Whether an environment builds the server that page generation runs and Nitro bundles. That server keeps its imports
 * of build modules (`BUILD_MODULES`) external: page generation serves them, and Nitro bundles them.
 */
export const importsBuildModules = (environment: { name: string }, project: { isDev: boolean }) =>
  environment.name === "ssr" && !project.isDev;

/** The options of `vuesho()`. */
export interface VueshoOptions {
  /** The site's theme module. @defaultValue "src/theme.ts" or "src/theme.js" when it exists */
  theme?: string;
  /** Ends URLs without a file extension with `/`, for hosts that only serve a folder's `index.html`. */
  trailingSlash?: boolean;
  /** Options for `@vitejs/plugin-vue`, added to those Vuesho sets. */
  vue?: VueOptions;
}

/** What the plugins of `vuesho()` know once the `config` hook of the first one ran. */
export interface Project {
  /** By its real path unless `resolve.preserveSymlinks`, as Vite names modules. */
  root: string;
  isDev: boolean;
  /** The folder of custom pages, `src/pages`. */
  pagesDir: string;
  config: EvaluatedConfig;
  /** How the build runs a module of the site, like the module of `slug` of `markdown`. */
  run: RunOptions;
  /** Nitro's options as its Vite plugin loads them, before it starts, which `vuesho run` reads. */
  nitroOptions: NitroOptions;
  /** The packages built on Vuesho, by name, each with the folder it is installed for. */
  builtOnVuesho: ReadonlyMap<string, string>;
  /** The first of `names` that exists in the root. */
  find(names: string[]): string | undefined;
}

/** What the plugins of `vuesho()` share. */
export interface State {
  options: VueshoOptions;
  getProject(): Project;
  /**
   * The code of each build module (`BUILD_MODULES`) by name, or a promise of it while the build still produces it, like
   * `image-sizes`, which page generation awaits.
   */
  buildModules: Map<string, string | Promise<string>>;
  /**
   * The reads of the sizes of each page's remote images in the server's build, by the page's id, which make up the
   * `image-sizes` build module.
   */
  imageSizeReads: Map<string, Promise<Record<string, SentSize>>>;
  components: PageComponents;
  slug: SlugModule;
  /** Whether `vuesho run` starts the site, in its own module runner, without Nitro's plugins. */
  runsScript: boolean;
}

/** What the plugin `vuesho` gives the command, as the `api` of a plugin (https://rollupjs.org/plugin-development/#direct-plugin-communication). */
export interface VueshoApi {
  /** Starts the site for `vuesho run`, before the server is created. */
  runScript(): void;
  /** Writes the files that editors and the type check read, for `vuesho prepare`, once Vite's config is resolved. */
  writeEditorFiles(): Promise<void>;
}

/**
 * A file as a pattern of `optimizeDeps.entries`, from the root and escaped, so `[slug].vue` isn't read as a class of
 * characters.
 */
export const scanPattern = (root: string, file: string) =>
  normalizePath(path.relative(root, file)).replace(/[\\!*?|^$()[\]{}+@]/g, "\\$&");

/** The URL of a module in the dev server (https://vite.dev/guide/api-environment-frameworks). */
export async function toDevUrl(root: string, id: string): Promise<string> {
  if (id.startsWith(`${root}/`)) return id.slice(root.length + 1);
  if (path.isAbsolute(id) && (await ifExists(stat(splitPath(id)[0])))) return `@fs${id}`;
  return `@id/${id.replace("\0", "__x00__")}`;
}

/** The id of a module from the root, as `@vitejs/plugin-vue` adds it to the `modules` of the SSR context. */
export const toRootId = (root: string, file: string) => normalizePath(path.relative(root, file));
