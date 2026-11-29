// The virtual modules of the plugin.
declare module "virtual:vuesho/config" {
  import type { Site } from "../site/site";
  const site: Site<any, any>;
  export default site;
}

// The modules that the build gives its server (`BUILD_MODULES` of `vite/state.ts`). The first makes a built server read
// the files of `serverFiles` that the build copied into its output (`vite/server-files.ts`).
declare module "virtual:vuesho/build/files" {}

declare module "virtual:vuesho/build/nitro-options" {
  import type { ServerNitroOptions } from "./nitro";
  const options: ServerNitroOptions;
  export default options;
}

declare module "virtual:vuesho/build/negotiations" {
  import type { Negotiation } from "../server/build";
  /** What the `build` hooks gave `negotiate`, which the Nitro plugin of `server/negotiation.ts` applies. */
  const negotiations: Negotiation[];
  export default negotiations;
}

declare module "virtual:vuesho/build/generated-pages" {
  /** The path of the site of each HTML file that the build generated, by its name in the output. */
  const pages: Record<string, string>;
  export default pages;
}

declare module "virtual:vuesho/theme" {
  import type { Theme } from "../app/index";
  const theme: Theme;
  export default theme;
  export const plugins: import("../app/theme").PluginThemeEntry[];
  /** The plugins of the site as the build read them for the app. */
  export const built: import("../site/plugin").BuiltPlugin[];
}

declare module "virtual:vuesho/routes" {
  import type { RouteRecord } from "../app/app";
  export const routes: RouteRecord[];
}

declare module "virtual:vuesho/pages" {
  import type { CustomPageInput } from "../routes/routes";
  export const pages: CustomPageInput[];
  /** A version of the pages and of the options of their `definePage()`, which changes when they change. */
  export const version: string;
}

declare module "virtual:vuesho/assets" {
  import type { ClientBuild } from "../assets/client-build";
  const assets: ClientBuild;
  export default assets;
}

// The components of the pages by name, which the server's Markdown forms of components write by their names.
declare module "virtual:vuesho/components" {
  const components: Record<string, unknown>;
  export default components;
}

declare module "virtual:vuesho/code-themes" {
  import type { Theme } from "@pierre/highlights";
  /** The code themes of `markdown.highlight` of the config, or `undefined` for the built-in ones. */
  const themes: Record<string, Theme> | undefined;
  export default themes;
}
