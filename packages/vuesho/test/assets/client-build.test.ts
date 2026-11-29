import { existsSync, readFileSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  parsePrivateModuleKey,
  formatPrivateModuleUrl,
  toClientBuild,
  type ClientManifest,
} from "../../src/assets/client-build";
import { toPageDataPath } from "../../src/pages/app-data";
import { defineI18n } from "../../src/i18n/index";
import { createSite } from "../../src/site/site";
import type { ServerOptions } from "../../src/server/handler";
import { launchBrowser } from "@vuesho/testing/browser";
import { build, listFiles, listen } from "@vuesho/testing/cli";
import { collectionOf } from "../collection";
import { serve } from "@vuesho/testing/serve";
import { payloadOf } from "../sites";
import { createProject } from "@vuesho/testing/project";

// The browser build of a site with three pages: the chunk of the app, the chunk of each page in its folder, and in
// that folder too, the chunks of three components that only pages load. The pages of the section import `_internal`, the
// home page and the team page import `_shared`, and the team page loads `_lazy` with `import()`.
const manifest: ClientManifest = {
  chunks: [
    ["/assets/app.js", [], [], [], false],
    ["/_vuesho/m/index-1.js", [], [0, 4], [], true],
    ["/_vuesho/m/team-1.js", [], [0, 3, 4], [6], true],
    ["/_vuesho/m/_internal-1.js", [], [0], [], false],
    ["/_vuesho/m/_shared-1.js", [], [0], [], false],
    ["/_vuesho/m/handbook-1.js", [], [0, 3], [], true],
    ["/_vuesho/m/_lazy-1.js", [], [0], [], true],
  ],
  modules: {
    "app.ts": 0,
    "content/index.md?collection=docs": 1,
    "content/internal/team.md?collection=docs": 2,
    "content/_internal.vue": 3,
    "content/_shared.vue": 4,
    "content/internal/handbook.md?collection=docs": 5,
    "content/internal/_lazy.vue": 6,
  },
  css: [],
};
const code = (name: string) => `import "../../assets/app.js";\nexport default "${name}";\n`;
const chunkFiles = ["index", "team", "_internal", "_shared", "handbook", "_lazy"].map(
  (name): [string, string] => [`_vuesho/m/${name}-1.js`, code(name)],
);

/** The site of three pages, with a session check of the section of the last two, a new site for each start. */
const memorySite = (guarded = true) =>
  createSite(
    collectionOf({
      "index.md": { title: "Home" },
      "internal/team.md": { title: "Team" },
      "internal/handbook.md": { title: "Handbook" },
    }).toSource(),
  ).plugins(
    guarded && {
      name: "site:session",
      middleware: {
        async handle(request, next, { page }) {
          if (page.startsWith("/internal/") && request.headers.get("cookie") !== "session=ok") {
            return new Response("Unauthorized", { status: 401 });
          }
          return next();
        },
      },
    },
  );

/** Builds the site of three pages into memory, with its route rules, and gives what the build kept out of its output. */
const buildInMemory = (
  options: Pick<ServerOptions, "static" | "routeRules">,
  assets = toClientBuild(manifest, { entry: "app.ts", app: "app.ts" }),
) =>
  serve(memorySite(options.static !== true && options.routeRules !== undefined), {
    assets,
    html: () => "<p>page</p>",
    output: Object.fromEntries(chunkFiles),
    ...options,
  }).build();

test("the build keeps the chunks of the pages it doesn't generate out of its public output, with the components that only those pages import", async () => {
  const routeRules = { "/internal/**": { prerender: false } };
  const { modules, files } = await buildInMemory({ routeRules });
  expect(modules).toEqual([
    { file: "team-1.js", code: code("team") },
    { file: "_internal-1.js", code: code("_internal") },
    { file: "handbook-1.js", code: code("handbook") },
    { file: "_lazy-1.js", code: code("_lazy") },
  ]);
  // The home page imports `_shared`, so it stays public.
  expect([...files.keys()].filter((file) => file.startsWith("/_vuesho/m/"))).toEqual([
    "/_vuesho/m/index-1.js",
    "/_vuesho/m/_shared-1.js",
  ]);

  // The server built with those chunks serves each one for a page that loads it, through the middleware of the page.
  const server = serve(memorySite(), {
    routeRules,
    assets: toClientBuild(
      manifest,
      { entry: "app.ts", app: "app.ts" },
      Object.fromEntries(modules.map(({ file, code }) => [file, async () => code])),
    ),
    html: () => "",
  });
  const get = (path: string, cookie?: string) =>
    server(path, cookie ? { headers: { cookie } } : {});
  const data = await (await get(toPageDataPath("/internal/team"), "session=ok")).json();
  const module = formatPrivateModuleUrl("/", "/internal/team", "team-1.js");
  expect(data.body.module).toBe(module);
  expect((await get(module)).status).toBe(401);
  const response = await get(module, "session=ok");
  expect(await response.text()).toBe(code("team"));
  expect(response.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
  const home = await (await get(toPageDataPath("/"))).json();
  expect(home.body.module).toBe("/_vuesho/m/index-1.js");

  // The server serves the component for each page of the section, and the middleware refuses it without a session.
  for (const page of ["/internal/team", "/internal/handbook"]) {
    const internal = formatPrivateModuleUrl("/", page, "_internal-1.js");
    expect((await get(internal)).status).toBe(401);
    expect(await (await get(internal, "session=ok")).text()).toBe(code("_internal"));
  }
  // The team page imports the public component from its own folder too, where a module exports the public chunk, so the
  // browser runs one copy of it. The home page and the handbook load nothing of it from the server.
  expect(
    await (
      await get(formatPrivateModuleUrl("/", "/internal/team", "_shared-1.js"), "session=ok")
    ).text(),
  ).toBe('export * from "/_vuesho/m/_shared-1.js";\n');
  for (const page of ["/", "/internal/handbook"]) {
    expect(
      (await get(formatPrivateModuleUrl("/", page, "_shared-1.js"), "session=ok")).status,
    ).toBe(404);
  }
  expect((await get(formatPrivateModuleUrl("/", "/", "_internal-1.js"), "session=ok")).status).toBe(
    404,
  );
  // The team page loads `_lazy` with `import()`, so the server serves it in the folder of the page, which doesn't
  // preload it.
  const lazy = formatPrivateModuleUrl("/", "/internal/team", "_lazy-1.js");
  expect(await (await get(lazy, "session=ok")).text()).toBe(code("_lazy"));
  expect(
    (await get(formatPrivateModuleUrl("/", "/internal/handbook", "_lazy-1.js"), "session=ok"))
      .status,
  ).toBe(404);

  // The page preloads the files it loads from the server, from the folder that names it.
  const html = await (await get("/internal/team", "session=ok")).text();
  const preloads = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(
    (match) => match[1],
  );
  expect(preloads).toEqual([
    module,
    formatPrivateModuleUrl("/", "/internal/team", "_internal-1.js"),
    formatPrivateModuleUrl("/", "/internal/team", "_shared-1.js"),
    "/assets/app.js",
    "/_vuesho/m/_shared-1.js",
  ]);
});

test("a static output keeps every chunk of pages, and a site that generates every page keeps them public", async () => {
  expect((await buildInMemory({ static: true })).modules).toEqual([]);
  const { modules, files } = await buildInMemory({});
  expect(modules).toEqual([]);
  expect([...files.keys()]).toEqual(expect.arrayContaining(chunkFiles.map(([file]) => `/${file}`)));
});

test("a page rendered on demand fails the build when `experimental.renderBuiltUrl` moves the scripts of the app to a CDN", async () => {
  const cdn: ClientManifest = {
    ...manifest,
    chunks: manifest.chunks.map(([url, ...rest]): ClientManifest["chunks"][number] => [
      `https://cdn.example.com${url}`,
      ...rest,
    ]),
  };
  await expect(
    buildInMemory(
      { routeRules: { "/internal/**": { prerender: false } } },
      toClientBuild(cdn, { entry: "app.ts", app: "app.ts" }),
    ),
  ).rejects.toThrow(
    "The server serves the modules of the pages that render on demand, which load the scripts of the app by relative URLs on the site, while `experimental.renderBuiltUrl` of the Vite config moves those scripts to another origin: return nothing from it for a `.js` file, or let the build generate every page.",
  );
});

// A file with params, which is a page for each of two values.
const { files: deployFiles } = collectionOf({
  "[framework]/meta.json": { staticParams: [{ framework: "waku" }, { framework: "astro" }] },
  "[framework]/deploy.md": { title: "Deploy" },
}).toSource();

/** Builds a site with the file of `deployFiles` into memory, with the route rules of a test. */
function buildFile(
  routeRules: ServerOptions["routeRules"],
  site: ServerOptions["site"] = createSite({ files: deployFiles }),
) {
  const assets = toClientBuild(
    {
      chunks: [
        ["/assets/app.js", [], [], [], false],
        ["/_vuesho/m/deploy-1.js", [], [0], [], true],
      ],
      modules: { "app.ts": 0, "content/[framework]/deploy.md?collection=docs": 1 },
      css: [],
    },
    { entry: "app.ts", app: "app.ts" },
  );
  const output = { "_vuesho/m/deploy-1.js": code("deploy") };
  return serve(site, { routeRules, assets, html: () => "", output }).build();
}

test("the pages of a file with params that a route rule renders some of on demand fail the build, naming the file and the rule", async () => {
  const fix =
    'and both are pages of "content/[framework]/deploy.md": the pages of a file share its module, which a page the build generates makes public, with the content of every page. Give the pages of the file the same `prerender`, or write the content of "/astro/deploy" in a file of its own.';
  await expect(buildFile({ "/astro/**": { prerender: false } })).rejects.toThrow(
    `The route rule "/astro/**" renders "/astro/deploy" on demand, while the build generates "/waku/deploy", ${fix}`,
  );
  // The pages of a dynamic source render on demand, unless a rule generates them.
  const dynamic = createSite({ files: () => deployFiles });
  await expect(buildFile({ "/waku/deploy": { prerender: true } }, dynamic)).rejects.toThrow(
    `The route rule "/waku/deploy" generates "/waku/deploy", while "/astro/deploy" renders on demand, ${fix}`,
  );

  // A page of another language that shows the file with the params of a page the build generates has its content.
  const i18n = defineI18n({
    languages: ["en", "cn"],
    defaultLanguage: "en",
    hideLocale: "default-locale",
  });
  const { paths } = await buildFile(
    { "/cn/**": { prerender: false } },
    createSite({ files: deployFiles }, { i18n }),
  );
  expect(paths).toEqual(expect.arrayContaining(["/waku/deploy", "/astro/deploy"]));
  expect(paths).not.toContain("/cn/astro/deploy");
});

// A section behind a session check, as the docs of deploying show it: a route rule renders it on demand, and the
// middleware of the site answers without the cookie. The build keeps the modules of its pages out of the public output,
// with the components that only they import, one of them with `import()`. The home page imports the other component, which
// stays public.
const files: Record<string, string> = {
  "content/index.md": `---\ntitle: Home\n---\n\nWelcome. See [the team](/internal/team).\n\n<Shared />\n\n<script setup>\nimport Shared from "./_shared.vue";\n</script>\n`,
  "content/_shared.vue": "<template><p>Shared by every page.</p></template>\n",
  "content/internal/team.md": `---\ntitle: Team\n---\n\nOnly for the team.\n\n<Internal />\n\n<Shared />\n\n<Lazy />\n\n<script setup>\nimport { defineAsyncComponent } from "vue";\nimport Internal from "./_internal.vue";\nimport Shared from "../_shared.vue";\n\nconst Lazy = defineAsyncComponent(() => import("./_lazy.vue"));\n</script>\n`,
  "content/internal/handbook.md": `---\ntitle: Handbook\n---\n\n<Internal />\n\n<script setup>\nimport Internal from "./_internal.vue";\n</script>\n`,
  "content/internal/_internal.vue": "<template><p>Kept in the section.</p></template>\n",
  "content/internal/_lazy.vue": "<template><p>Loaded when it shows.</p></template>\n",
  "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins({
  name: "site:session",
  middleware: {
    async handle(request, next, { page }) {
      if (page.startsWith("/internal/") && !request.headers.get("cookie")?.includes("session=ok")) {
        return new Response("Unauthorized", { status: 401 });
      }
      return next();
    },
  },
});
`,
  "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: { routeRules: { "/internal/**": { prerender: false } } },
});
`,
};

const SECRET = "Only for the team";
const INTERNAL = "Kept in the section";
const SHARED = "Shared by every page";
const LAZY = "Loaded when it shows";

describe("a site built with a section behind a session check", () => {
  let root: string;
  beforeAll(async () => {
    root = await createProject(files);
    build(root);
  }, 120_000);
  afterAll(() => rm(root, { recursive: true, force: true }));

  const session = { headers: { cookie: "session=ok" } };

  /** Starts the built server for a test, with a function that requests a path of it. */
  async function server() {
    const url = await listen([path.join(root, ".output/server/index.mjs")]);
    const get = (pathname: string, init?: RequestInit) => fetch(new URL(pathname, url), init);
    /** The URL of the module of a page, as its data gives it. */
    const moduleOf = async (page: string, init?: RequestInit) => {
      const data = await (
        await get(`/_vuesho/pages${page === "/" ? "/index" : page}.json`, init)
      ).json();
      return (data as { body: { module: string } }).body.module;
    };
    /**
     * The files that the module of a page rendered on demand imports from its own folder, each with its URL there and
     * its code.
     */
    const ownImports = async (page: string) => {
      const module = await moduleOf(page, session);
      const folder = module.slice(0, module.lastIndexOf("/") + 1);
      const code = await (await get(module, session)).text();
      return Promise.all(
        [...code.matchAll(/from"\.\/([\w.-]+\.js)"/g)].map(async ([, file]) => {
          const response = await get(folder + file, session);
          return { file: file!, url: folder + file, code: await response.text() };
        }),
      );
    };
    return { url, get, moduleOf, ownImports };
  }

  test("the public output has the modules of a generated page and of its component, and none has the content of a page rendered on demand or of a component that only such pages import", () => {
    const output = path.join(root, ".output/public");
    const chunks = readdirSync(path.join(output, "_vuesho/m"));
    expect(chunks.some((file) => file.startsWith("index-"))).toBe(true);
    expect(chunks.some((file) => file.startsWith("team-"))).toBe(false);
    expect(
      chunks.filter((file) =>
        readFileSync(path.join(output, "_vuesho/m", file), "utf8").includes(SHARED),
      ),
    ).toHaveLength(1);
    for (const file of listFiles(output)) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toContain(SECRET);
      expect(text, file).not.toContain(INTERNAL);
      expect(text, file).not.toContain(LAZY);
    }
    expect(existsSync(path.join(output, "internal"))).toBe(false);
  });

  test("the server serves the module of a page rendered on demand at a URL that names the page, to a request the middleware lets through", async () => {
    const { get, moduleOf } = await server();
    const module = await moduleOf("/internal/team", session);
    const match = /^\/_vuesho\/p-([\w-]+)\/(team-[\w-]+\.js)$/.exec(module);
    expect(match, module).not.toBeNull();
    expect(parsePrivateModuleKey(match![1]!)).toBe("/internal/team");

    const allowed = await get(module, session);
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    const code = await allowed.text();
    expect(code).toContain(SECRET);
    // The chunk imports the chunks of the app with the same URLs from where the server serves it.
    expect(code).toMatch(/from"\.\.\/\.\.\/assets\//);

    // The middleware guards the page, its data and its module with one check.
    expect((await get("/internal/team")).status).toBe(401);
    expect((await get("/_vuesho/pages/internal/team.json")).status).toBe(401);
    expect((await get(module)).status).toBe(401);
  });

  test("the server serves the component that only pages rendered on demand import for each of them, and a module that exports a public component", async () => {
    const { ownImports } = await server();
    const team = await ownImports("/internal/team");
    const internal = team.find(({ code }) => code.includes(INTERNAL))!;
    expect(internal, JSON.stringify(team)).toBeDefined();
    // The handbook imports it from its own folder.
    const handbook = await ownImports("/internal/handbook");
    expect(handbook.find(({ file }) => file === internal.file)?.code).toBe(internal.code);

    // The team page imports the component of the home page from its folder too, where a module exports the public chunk.
    const shared = team.find(({ code }) => code.startsWith("export * from"))!;
    expect(shared.code).toBe(`export * from "/_vuesho/m/${shared.file}";\n`);
    expect(
      readFileSync(path.join(root, ".output/public/_vuesho/m", shared.file), "utf8"),
    ).toContain(SHARED);
  });

  test("the route of private modules answers only the module of a page that the content has", async () => {
    const { get, moduleOf } = await server();
    const module = await moduleOf("/internal/team", session);
    const file = module.slice(module.lastIndexOf("/") + 1);
    // A page the content doesn't have, and a module that isn't the page's.
    expect(
      (await get(formatPrivateModuleUrl("/", "/internal/missing", file), session)).status,
    ).toBe(404);
    expect(
      (await get(formatPrivateModuleUrl("/", "/internal/team", "index-0.js"), session)).status,
    ).toBe(404);
  });

  test("the page rendered on demand preloads its modules from the server, and a generated page from the public output", async () => {
    const { get, moduleOf, ownImports } = await server();
    const team = await (await get("/internal/team", session)).text();
    const module = await moduleOf("/internal/team", session);
    expect(team).toContain(`<link rel="modulepreload" href="${module}">`);
    for (const { url, file, code } of await ownImports("/internal/team")) {
      expect(team).toContain(`<link rel="modulepreload" href="${url}">`);
      // The public component is preloaded from the public output too, where the module of the folder imports it.
      const preloaded = team.includes(`<link rel="modulepreload" href="/_vuesho/m/${file}">`);
      expect(preloaded, file).toBe(code.startsWith("export * from"));
    }
    expect(team).not.toMatch(/href="\/_vuesho\/m\/team-/);
    expect(payloadOf(team).loaded["/_vuesho/pages/internal/team.json"]).toMatchObject({
      body: { module },
    });

    const home = await get("/");
    expect(await home.text()).toMatch(
      /<link rel="modulepreload" href="\/_vuesho\/m\/index-[\w-]+\.js">/,
    );
    const homeModule = await moduleOf("/");
    const chunk = await get(homeModule);
    expect(chunk.status).toBe(200);
    expect(chunk.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  });

  test(
    "a navigation in the browser shows the page rendered on demand from its module on the server",
    { timeout: 60_000 },
    async () => {
      const { url } = await server();
      const browser = await launchBrowser();
      try {
        const page = await browser.open();
        await page.goto(new URL("/", url).href);
        // Before the app mounts, the browser follows a link as a new document.
        await page.waitFor(`!!document.getElementById("app").__vue_app__`, "the app to mount");
        await page.evaluate(`document.cookie = "session=ok; path=/"; window.__document = true`);
        await page.click('a[href="/internal/team"]');
        // The page shows its components, which its module imports from the server, the last one with `import()`, whose
        // dependencies Vite preloads from the folder of the module too.
        await page.waitFor(
          `[${[SECRET, INTERNAL, SHARED, LAZY].map((text) => JSON.stringify(text)).join(", ")}].every((text) => document.body.textContent.includes(text))`,
          "the content of the page rendered on demand",
        );
        expect(await page.evaluate<boolean>("window.__document === true")).toBe(true);
        const loaded = await page.evaluate<{ pathname: string; status: number }[]>(
          `performance.getEntriesByType("resource").map((entry) => ({ pathname: new URL(entry.name).pathname, status: entry.responseStatus }))`,
        );
        const fromServer = loaded.filter(({ pathname }) => pathname.startsWith("/_vuesho/p-"));
        // The page, its three components and the helper that `@vitejs/plugin-vue` gives them.
        expect(new Set(fromServer.map(({ pathname }) => pathname)).size).toBe(5);
        // The browser requests the favicon by itself, and the site has none.
        const failed = loaded.filter(
          ({ pathname, status }) => status >= 400 && pathname !== "/favicon.ico",
        );
        expect(failed).toEqual([]);
        expect(page.problems).toEqual([]);
      } finally {
        await browser.close();
      }
    },
  );
});
