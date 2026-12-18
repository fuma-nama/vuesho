declare module "virtual:vuesho/config" {
  import type { Site } from "../site/site";
  const site: Site<any, any>;
  export default site;
}

declare module "virtual:vuesho/build/files" {}

declare module "virtual:vuesho/build/nitro-options" {
  import type { ServerNitroOptions } from "./nitro";
  const options: ServerNitroOptions;
  export default options;
}

declare module "virtual:vuesho/build/negotiations" {
  import type { Negotiation } from "../server/build";
  const negotiations: Negotiation[];
  export default negotiations;
}

declare module "virtual:vuesho/build/generated-pages" {
  const pages: Record<string, string>;
  export default pages;
}

declare module "virtual:vuesho/theme" {
  import type { Theme } from "../app/index";
  const theme: Theme;
  export default theme;
  export const plugins: import("../app/theme").PluginThemeEntry[];
  export const built: import("../site/plugin").BuiltPlugin[];
}

declare module "virtual:vuesho/routes" {
  import type { RouteRecord } from "../app/app";
  export const routes: RouteRecord[];
}

declare module "virtual:vuesho/pages" {
  import type { CustomPageInput } from "../routes/routes";
  export const pages: CustomPageInput[];
  export const version: string;
  export const imports: readonly object[];
}

declare module "virtual:vuesho/assets" {
  import type { ClientBuild } from "../assets/client-build";
  const assets: ClientBuild;
  export default assets;
}

declare module "virtual:vuesho/components" {
  const components: Record<string, unknown>;
  export default components;
}

declare module "virtual:vuesho/highlight-options" {
  import type { AppHighlightOptions } from "../highlight/highlighter";
  const options: AppHighlightOptions;
  export default options;
}
