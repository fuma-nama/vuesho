import { stat } from "node:fs/promises";
import type { Options as VueOptions } from "@vitejs/plugin-vue";
import type { NitroOptions } from "nitro/types";
import path from "node:path";
import { normalizePath } from "vite";
import type { PageComponents, SlugModule } from "../markdown/vite/modules";
import type { EvaluatedConfig, RunOptions } from "./config";
import { splitPath } from "../routes/paths";
import { ifExists } from "../site/file-path";

export const PLUGIN_NAME = "vuesho";

export const PREFIX = "virtual:vuesho/";

export const BUILD_MODULES = `${PREFIX}build/`;

export const toValueModule = (value: unknown) => `export default ${JSON.stringify(value)};\n`;

export const isServerBuild = (environment: { name: string }, project: { isDev: boolean }) =>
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

export interface Project {
  root: string;
  isDev: boolean;
  pagesDir: string;
  config: EvaluatedConfig;
  run: RunOptions;
  nitroOptions: NitroOptions;
  builtOnVuesho: ReadonlyMap<string, string>;
  find(names: string[]): string | undefined;
}

export interface State {
  options: VueshoOptions;
  getProject(): Project;
  buildModules: Map<string, string | Promise<string>>;
  components: PageComponents;
  slug: SlugModule;
  runsScript: boolean;
}

export interface VueshoApi {
  runScript(): void;
  writeEditorFiles(): Promise<void>;
}

export const scanPattern = (root: string, file: string) =>
  normalizePath(path.relative(root, file)).replace(/[\\!*?|^$()[\]{}+@]/g, "\\$&");

export async function toDevUrl(root: string, id: string): Promise<string> {
  if (id.startsWith(`${root}/`)) return id.slice(root.length + 1);
  if (path.isAbsolute(id) && (await ifExists(stat(splitPath(id)[0])))) return `@fs${id}`;
  return `@id/${id.replace("\0", "__x00__")}`;
}

export const toRootId = (root: string, file: string) => normalizePath(path.relative(root, file));
