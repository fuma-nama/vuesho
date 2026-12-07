// The server render runs in the main process of Vitest, without `window` and `document`, since jsdom is global in a
// worker and libraries check for it once when they load, like `isClient` of VueUse.
import { createServer } from "vite";
import type { TestProject } from "vitest/node";
import type { TestPage } from "./app";

export interface ServerRender {
  html: string;
  warnings: string[];
  modules: string[];
  page?: TestPage;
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
    const entry = await server.ssrLoadModule("/test/hydration/server-entry.ts");
    project.provide("rendered", await entry.render());
  } finally {
    await server.close();
  }
}
