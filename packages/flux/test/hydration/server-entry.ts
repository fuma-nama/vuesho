// The global setup loads this with `ssrLoadModule()`, so the `.vue` files are compiled for the server, as on a site.
import { createTestApp, renderApps } from "@vuesho/testing/app";
import { pages } from "../layouts";

export const render = () =>
  renderApps(
    Object.fromEntries(
      Object.entries(pages).map(([name, { site, page }]) => [
        name,
        async () => createTestApp(site, await page()),
      ]),
    ),
  );
