// The module of the app that the browser's entry and the server's share, so what it imports, like the stylesheet of the
// theme, is what every page loads (`app` of `ClientBuild`).
import { routes } from "virtual:vuesho/routes";
import own, { plugins } from "virtual:vuesho/theme";
import { createApp, type AppStart } from "./app";
import type { Load } from "./data-routes";
import { resolveTheme } from "./theme";

/** The theme of the site, resolved once: the server checks the themes of the plugins when it starts. */
export const theme = resolveTheme(own, plugins);

/** Creates the app of the site with its theme and its custom pages. */
export const createSiteApp = (
  url: string,
  base: string,
  lang: string,
  load: Load,
  start?: AppStart,
) => createApp({ theme, routes }, url, base, lang, load, start);
