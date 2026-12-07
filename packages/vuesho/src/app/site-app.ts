import { routes } from "virtual:vuesho/routes";
import own, { plugins } from "virtual:vuesho/theme";
import { createApp, type AppStart } from "./app";
import type { Load } from "./data-routes";
import { resolveTheme } from "./theme";

export const theme = resolveTheme(own, plugins);

export const createSiteApp = (
  url: string,
  base: string,
  lang: string,
  load: Load,
  start?: AppStart,
) => createApp({ theme, routes }, url, base, lang, load, start);
