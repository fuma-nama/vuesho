// `ui/render.ts` loads this module with `ssrLoadModule()`, so the `.vue` files are compiled for the server, as on a site.
import { createTestApp, renderApps } from "@vuesho/testing/app";
import { pages } from "../ui/layouts";
import { plainApp } from "./plain";

export const render = () =>
  renderApps({
    ...Object.fromEntries(
      Object.entries(pages).map(([name, { site, page }]) => [
        name,
        async () => createTestApp(site, await page()),
      ]),
    ),
    plain: async () => plainApp(),
  });
