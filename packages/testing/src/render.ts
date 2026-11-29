// The server half of `test/hydration.test.ts` of a package: the global setup of its `hydration` project, which renders
// the pages of its `test/hydration/server-entry.ts`.
//
// A page must render the same HTML on the server and in the browser, so the test hydrates what the server rendered.
// The server render has to run without `window` and `document`, as on a real server. Code that reads them while
// rendering then takes its server branch, and a mismatch shows. A jsdom test can't do that, because jsdom is global in
// its worker and libraries check for it once when they load, like `isClient` of VueUse. So the pages are rendered here,
// in the main process of Vitest, with the `.vue` files compiled for the server by Vite's `ssrLoadModule()`. The HTML
// reaches the test through `provide()`, and nothing is written to disk.
import { createServer } from "vite";
import type { TestProject } from "vitest/node";
import type { TestPage } from "./app";

export interface ServerRender {
  html: string;
  warnings: string[];
  /** The `.vue` files the render used, from the root of the project. */
  modules: string[];
  /** The page the server rendered, which the browser hydrates with. */
  page?: TestPage;
  /** Set when the render threw, so that one broken page doesn't stop the tests of the others. */
  error?: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    rendered: Record<string, ServerRender>;
  }
}

export default async function renderOnServer(project: TestProject) {
  const server = await createServer({
    root: project.config.root,
    configFile: project.viteConfig.configFile,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    // The entry renders the pages, usually with `renderApps()` of `app.ts`.
    const entry = await server.ssrLoadModule("/test/hydration/server-entry.ts");
    project.provide("rendered", await entry.render());
  } finally {
    await server.close();
  }
}
