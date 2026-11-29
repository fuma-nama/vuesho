import { expect, test } from "vitest";
import type { Build } from "../../src/vite/nitro";
import { toValueModule } from "../../src/vite/state";
import { setupNitro } from "@vuesho/testing/project";

test("the Nitro module keeps the route rules that set `prerender`, and turns off Nitro's prerenderer", () => {
  const nitroOf = (options: { dev?: boolean; static?: boolean }) =>
    setupNitro({ externals: new Map(), nitroImports: new Map() } satisfies Build, {
      ...options,
      routeRules: { "/internal/**": { prerender: false }, "/api/**": { cors: true } },
      // A preset sets this, like `crawlLinks` of the `static` preset, though the config files of the site don't.
      prerender: { crawlLinks: true },
    });
  const serverOptions = (isStatic: boolean) =>
    toValueModule({
      routeRules: { "/internal/**": { prerender: false } },
      static: isStatic,
      preset: undefined,
    });

  const plain = nitroOf({});
  expect(plain.modules.get("nitro-options")).toBe(serverOptions(false));
  // No secret of Vercel, like a `bypassToken`, which the ISR routes and Nitro's would get.
  expect((plain.options as { vercel?: object }).vercel).toBeUndefined();
  // Vuesho generates the paths of the site, so Nitro's list is emptied and its crawler turned off.
  expect(plain.options.prerender.crawlLinks).toBe(false);
  const routes = new Set(["/", "/404.html"]);
  plain.hooks["prerender:routes"]!(routes as never);
  expect(routes.size).toBe(0);
  // A static output has no server, but development is one, so the pages render on demand there.
  expect(nitroOf({ dev: true }).modules.get("nitro-options")).toBe(serverOptions(false));
  expect(nitroOf({ static: true }).modules.get("nitro-options")).toBe(serverOptions(true));
  expect(nitroOf({ dev: true, static: true }).modules.get("nitro-options")).toBe(
    serverOptions(false),
  );
});

test("a `prerender` option of Nitro that Vuesho doesn't read fails, where the site writes it", () => {
  const setup = (vite: object | undefined, layer: object) =>
    setupNitro(
      { viteNitro: vite, externals: new Map(), nitroImports: new Map() },
      { layers: [{ cwd: "/site", configFile: "/site/nitro.config.ts", config: layer }] },
    );
  expect(() => setup({ prerender: { routes: ["/feed"] } }, {})).toThrow(
    '[Vuesho] `prerender.routes` of Nitro, in the `nitro` options of the Vite config, is not read by Vuesho: the build generates the files of the site itself, every page and route that renders `static`, and fails on one that fails. To generate another path, give its route `render: "static"`, or add a route rule like `routeRules: { "/feed.xml": { prerender: true } }`; to render a path on demand, a rule like `routeRules: { "/internal/**": { prerender: false } }`. Remove the option.',
  );
  expect(() => setup(undefined, { prerender: { ignore: ["/a"], concurrency: 4 } })).toThrow(
    '[Vuesho] `prerender.ignore`, `prerender.concurrency` of Nitro, in nitro.config.ts, are not read by Vuesho: the build generates the files of the site itself, every page and route that renders `static`, and fails on one that fails. To generate another path, give its route `render: "static"`, or add a route rule like `routeRules: { "/feed.xml": { prerender: true } }`; to render a path on demand, a rule like `routeRules: { "/internal/**": { prerender: false } }`. Remove these options.',
  );
  // `autoSubfolderIndex` sets how the file of a page is named, which Vuesho reads, so it doesn't fail.
  expect(() => setup({ prerender: { autoSubfolderIndex: false } }, {})).not.toThrow();
});

test("a `cache` rule of pages applies to the data the browser loads for them, unless a rule of the data sets one", () => {
  const routeRules: Record<string, object> = {
    "/changelog/**": { cache: { maxAge: 3600 } },
    "/about": { cache: { maxAge: 60 }, headers: { "x-page": "about" } },
    "/blog/*": { cache: { swr: true } },
    "/live": { cache: false },
    "/internal/**": { prerender: false },
    "/**": { cache: { maxAge: 1 } },
    // The site's own rule of the data of a page wins.
    "/_vuesho/pages/about.json": { cache: false },
  };
  setupNitro({ externals: new Map(), nitroImports: new Map() }, { routeRules });
  expect(routeRules).toEqual({
    "/changelog/**": { cache: { maxAge: 3600 } },
    "/_vuesho/pages/changelog/**": { cache: { maxAge: 3600 } },
    "/_vuesho/pages/changelog.json": { cache: { maxAge: 3600 } },
    "/about": { cache: { maxAge: 60 }, headers: { "x-page": "about" } },
    "/_vuesho/pages/about.json": { cache: false },
    "/blog/*": { cache: { swr: true } },
    "/_vuesho/pages/blog/*": { cache: { swr: true } },
    "/live": { cache: false },
    "/_vuesho/pages/live.json": { cache: false },
    "/internal/**": { prerender: false },
    "/**": { cache: { maxAge: 1 } },
    "/_vuesho/pages/**": { cache: { maxAge: 1 } },
    "/_vuesho/m/**": { headers: { "cache-control": "public, max-age=31536000, immutable" } },
  });
});

test("the chunks of pages are cached for a year like the other files of the browser build, unless the site sets a header", () => {
  const setup = (routeRules: Record<string, object>) => {
    setupNitro({ externals: new Map(), nitroImports: new Map() }, { routeRules });
    return routeRules["/_vuesho/m/**"];
  };
  expect(setup({})).toEqual({
    headers: { "cache-control": "public, max-age=31536000, immutable" },
  });
  expect(
    setup({ "/_vuesho/m/**": { headers: { "cache-control": "no-cache", "x-chunk": "1" } } }),
  ).toEqual({ headers: { "cache-control": "no-cache", "x-chunk": "1" } });
  expect(setup({ "/_vuesho/m/**": { headers: false } })).toEqual({ headers: false });
});

test("a static output on a Worker of Cloudflare writes a page for a redirect of an exact path, since Nitro writes only its `_headers`", () => {
  const setup = (preset: string) =>
    setupNitro({ externals: new Map(), nitroImports: new Map() } satisfies Build, {
      static: true,
      preset,
      layers: [
        {
          cwd: "/site",
          config: {
            routeRules: {
              "/old": { redirect: "/guide" },
              "/legacy/**": { redirect: { to: "/guide/**", status: 301 } },
              "/**": { headers: { "x-frame-options": "DENY" } },
            },
          },
        },
      ],
    });

  const worker = setup("cloudflare-module");
  expect(worker.modules.get("nitro-options")).toBe(
    toValueModule({
      routeRules: {},
      static: true,
      preset: "cloudflare-module",
      redirects: { "/old": "/guide" },
    }),
  );
  expect(worker.warnings).toEqual([
    'The output is static, and the files that Nitro writes for its host keep only some of its route rules, so no file keeps the `redirect` of "/legacy/**": set them in the config of the host. A redirect of an exact path is written as a page that redirects.',
  ]);

  // Cloudflare Pages reads the `_redirects` that Nitro writes.
  const pages = setup("cloudflare-pages-static");
  expect(pages.modules.get("nitro-options")).toBe(
    toValueModule({ routeRules: {}, static: true, preset: "cloudflare-pages-static" }),
  );
  expect(pages.warnings).toEqual([]);
});

test("a static output names each route rule that the files of its host don't keep, a proxy and CORS included", () => {
  const setup = (preset: string) =>
    setupNitro({ externals: new Map(), nitroImports: new Map() } satisfies Build, {
      static: true,
      preset,
      layers: [
        {
          cwd: "/site",
          config: {
            routeRules: {
              "/api/**": { proxy: "https://api.example.com/**" },
              "/data/**": { cors: true },
              "/**": { headers: { "x-frame-options": "DENY" } },
            },
          },
        },
      ],
    });

  expect(setup("github-pages").warnings).toEqual([
    'The output is static, and its host reads none of Nitro\'s route rules, so no file keeps the `proxy` of "/api/**", the `cors` of "/data/**", the `headers` of "/**": set them in the config of the host. A redirect of an exact path is written as a page that redirects.',
  ]);
  // Netlify reads the redirects and the headers that Nitro writes, and Nitro writes no proxy there.
  expect(setup("netlify-static").warnings).toEqual([
    'The output is static, and the files that Nitro writes for its host keep only some of its route rules, so no file keeps the `proxy` of "/api/**": set them in the config of the host. A redirect of an exact path is written as a page that redirects.',
  ]);
  expect(setup("vercel-static").warnings).toEqual([]);
});
