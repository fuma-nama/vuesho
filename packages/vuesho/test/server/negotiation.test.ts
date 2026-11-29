import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import type { BuildResult, Negotiation } from "../../src/server/build";
import { resolveBuiltFile } from "../../src/vite/deps";
import { createVercelRoutes, writeNetlifyEdgeFunctions } from "../../src/vite/host-config";
import { build, listen } from "@vuesho/testing/cli";
import { createProject, setupNitro, writeProject } from "@vuesho/testing/project";

/** The expression, anchored as the build gives it, of a request that names `text/markdown` in `Accept`. */
const VALUE = String.raw`^(?:.*text/markdown.*)$`;
const negotiation = (url: string, to: string): Negotiation => ({
  url,
  to,
  header: "Accept",
  value: VALUE,
});
const matchesAccept = (value: string) => new RegExp(value).test("text/markdown");

test("on Vercel, the routes of the files of one rule share patterns, each a branch of the path without its trailing slash, at most 4,096 characters long", () => {
  const pages = Array.from({ length: 300 }, (_, i) => `/docs/a-rather-long-page-name-${i}`);
  const routes = createVercelRoutes([
    negotiation("/docs/", "/docs/index.md"),
    ...pages.map((url) => negotiation(`${url}/`, `${url}.md`)),
  ]);
  // Each pattern adds `Vary` to the page and its Markdown, then sends a request that matches the header to the Markdown.
  expect(routes[0]).toEqual({
    src: String.raw`^(\/docs)/?$`,
    headers: { Vary: "Accept" },
    continue: true,
    caseSensitive: true,
  });
  expect(routes[1]).toEqual({
    src: String.raw`^(\/docs)/?$`,
    has: [{ type: "header", key: "Accept", value: VALUE }],
    dest: "$1/index.md",
    headers: { "Cache-Control": "private" },
    continue: true,
    caseSensitive: true,
  });
  const rewrites = routes.slice(2).filter((route) => route.dest);
  expect(rewrites.length).toBeGreaterThan(1);
  for (const route of rewrites) {
    expect(route.src.length).toBeLessThanOrEqual(4096);
    expect(route.dest).toBe("$1.md");
  }
  for (const page of pages) {
    const matching = rewrites.filter((route) => new RegExp(route.src).test(`${page}/`));
    expect(matching, page).toHaveLength(1);
    expect(`${page}/`.replace(new RegExp(matching[0]!.src), matching[0]!.dest!)).toBe(`${page}.md`);
  }
});

test("on Vercel, the routes of a page whose path has characters that a URL encodes match the path decoded and encoded, as those of the audiences do", () => {
  const encoded = "/docs/%E3%82%AC%E3%82%A4%E3%83%89";
  const routes = createVercelRoutes([negotiation(`${encoded}/`, `${encoded}.md`)]);
  const rewrite = routes.find((route) => route.dest)!;
  for (const [path, file] of [
    ["/docs/ガイド/", "/docs/ガイド.md"],
    [`${encoded}/`, `${encoded}.md`],
    [encoded, `${encoded}.md`],
  ]) {
    for (const route of routes) expect(new RegExp(route.src).test(path!), path).toBe(true);
    expect(path!.replace(new RegExp(rewrite.src), rewrite.dest!), path).toBe(file);
  }
  expect(new RegExp(rewrite.src).test("/docs/ガイド/other")).toBe(false);
});

/**
 * Runs the Nitro module of the build for a preset, on a server whose build gave `negotiate` the files of `negotiated`,
 * and generated `files`, whose content is their path. `compiled` runs after `beforeCompiled`, which stands for the
 * preset's own hook.
 */
async function buildFor(
  preset: string,
  negotiated: Negotiation[],
  options: {
    static?: boolean;
    files?: BuildResult["generated"];
    baseURL?: string;
    azure?: { config?: { routes?: unknown[] } };
    beforeCompiled?: (dir: string) => void;
  } = {},
) {
  const { files = [] } = options;
  const result = { paths: [], generated: files, modules: [], negotiated, serverFiles: [] };
  const dir = await writeProject({
    "server.mjs": `export const generate = async () => (${JSON.stringify(result)});\n`,
    ...Object.fromEntries(files.map(({ file, path }) => [`public/${file}`, path])),
  });
  const server = path.join(dir, "server.mjs");
  const nitro = setupNitro(
    { server, serverDir: dir, externals: new Map(), nitroImports: new Map() },
    {
      static: options.static ?? false,
      preset,
      baseURL: options.baseURL ?? "/",
      rootDir: dir,
      plugins: [] as string[],
      output: { publicDir: path.join(dir, "public"), serverDir: path.join(dir, "server") },
      vercel: undefined as undefined | { config?: { routes?: unknown[]; overrides?: object } },
      azure: options.azure,
      cloudflare: undefined as
        | undefined
        | { wrangler?: { assets?: { run_worker_first?: string[] | boolean } } },
    },
  );
  await nitro.hooks["vite:compile:before"]!();
  options.beforeCompiled?.(dir);
  await nitro.hooks.compiled?.();
  return { dir, options: nitro.options };
}

test("each host applies what the `build` hooks negotiated: Vercel with routes, Netlify with an edge function, Cloudflare with its Worker first on the paths, and another server with a plugin of Nitro", async () => {
  const negotiated = [negotiation("/guide", "/guide.md")];
  const plugin = resolveBuiltFile("negotiation");

  for (const preset of ["vercel", "vercel-static"]) {
    const { options } = await buildFor(preset, negotiated, { static: preset.endsWith("-static") });
    expect(options.vercel?.config?.routes, preset).toEqual(createVercelRoutes(negotiated));
    expect(options.plugins, preset).toEqual([]);
  }
  for (const preset of ["netlify", "netlify-edge", "netlify-static"]) {
    const { dir, options } = await buildFor(preset, negotiated, {
      static: preset.endsWith("-static"),
    });
    const file = path.join(dir, ".netlify/v1/edge-functions/vuesho-negotiation.mjs");
    expect(existsSync(file), preset).toBe(true);
    expect(options.plugins, preset).toEqual([]);
  }
  for (const preset of ["node-server", "cloudflare-module"]) {
    expect((await buildFor(preset, negotiated)).options.plugins, preset).toEqual([plugin]);
  }
  // Cloudflare serves the files before the Worker unless the Worker runs first on their paths, a list that the build
  // joins to the site's own, unless the site runs the Worker first everywhere.
  const cloudflare = await buildFor("cloudflare-module", negotiated);
  expect(cloudflare.options.cloudflare?.wrangler?.assets?.run_worker_first).toEqual(["/guide"]);
  expect((await buildFor("node-server", negotiated)).options.cloudflare).toBeUndefined();
  // Cloudflare's static output runs nothing before its files, so it serves them as they are.
  const staticCloudflare = await buildFor("cloudflare-module", negotiated, { static: true });
  expect(staticCloudflare.options.cloudflare).toBeUndefined();
  expect(staticCloudflare.options.plugins).toEqual([]);
  // A static host without rules on headers serves the files as they are, and a build without negotiated files adds
  // nothing to a server.
  const github = await buildFor("github-pages", negotiated, { static: true });
  expect(github.options.plugins).toEqual([]);
  expect(github.options.vercel?.config?.routes).toBeUndefined();
  expect((await buildFor("node-server", [])).options.plugins).toEqual([]);
});

// Nitro's presets of Vercel and Azure read the routes of its prerenderer, which the generation of the files replaces.
test("Vercel gets the overrides of the generated files, and Azure routes the generated pages to their files", async () => {
  const files = [
    { file: "index.html", path: "/", type: "text/html; charset=utf-8" },
    { file: "guide.html", path: "/guide", type: "text/html; charset=utf-8" },
    { file: "api/index.html", path: "/api", type: "text/html; charset=utf-8" },
    { file: "feed", path: "/feed", type: "application/json" },
    { file: "llms.txt", path: "/llms.txt", type: "text/plain; charset=utf-8" },
  ];
  const vercel = await buildFor("vercel", [], { files, baseURL: "/docs/" });
  expect(vercel.options.vercel?.config?.overrides).toEqual({
    "docs/guide.html": { path: "docs/guide" },
    "docs/feed": { contentType: "application/json" },
  });

  // The preset empties the home page in its `compiled` hook, before the build writes it back.
  const empty = (dir: string) => writeFileSync(path.join(dir, "public/index.html"), "");
  const azure = await buildFor("azure-swa", [], { files, beforeCompiled: empty });
  expect(azure.options.azure?.config?.routes).toEqual([
    { route: "/", rewrite: "/index.html" },
    { route: "/index.html" },
    { route: "/guide", rewrite: "/guide.html" },
    { route: "/api", rewrite: "/api/index.html" },
  ]);
  expect(readFileSync(path.join(azure.dir, "public/index.html"), "utf8")).toBe("/");
  // Without a generated home page, the preset's routes of `/` stay, and a route of the site's own comes first.
  const own = { route: "/guide", redirect: "/start" };
  const partial = await buildFor("azure-swa", [], {
    files: files.slice(1),
    azure: { config: { routes: [own] } },
  });
  expect(partial.options.azure?.config?.routes).toEqual([
    own,
    { route: "/api", rewrite: "/api/index.html" },
  ]);
  // Under a base path, the preset's file and routes are at the root of the output, outside the site.
  const based = await buildFor("azure-swa", [], {
    files,
    baseURL: "/docs/",
    beforeCompiled: empty,
  });
  expect(based.options.azure).toBeUndefined();
});

test("on Netlify, the edge function runs for a request whose header matches only, and answers it with the other file, with `Vary` and `Cache-Control: private`", async () => {
  // An earlier build negotiated on another header too, and the site has an edge function of its own.
  const dir = await writeProject({
    ".netlify/v1/edge-functions/vuesho-negotiation-1.mjs": "export default () => {};\n",
    ".netlify/v1/edge-functions/own.mjs": "export default () => {};\n",
  });
  const functions = path.join(dir, ".netlify/v1/edge-functions");
  await writeNetlifyEdgeFunctions(dir, [
    negotiation("/docs/guide", "/docs/guide.md"),
    negotiation("/docs/", "/docs/index.md"),
    negotiation("/docs/v(2)", "/docs/v(2).md"),
  ]);
  expect(existsSync(path.join(functions, "vuesho-negotiation-1.mjs"))).toBe(false);
  expect(existsSync(path.join(functions, "own.mjs"))).toBe(true);

  const file = path.join(functions, "vuesho-negotiation.mjs");
  const edge = (await import(pathToFileURL(file).href)) as {
    default: (request: Request) => Promise<Response | undefined>;
    config: { path: string[]; header: Record<string, string>; method?: string[] };
  };
  // Each path is a pattern of `URLPattern` that matches the URL of its page only.
  const patterns = edge.config.path.map((pathname) => new URLPattern({ pathname }));
  for (const [i, pathname] of ["/docs/guide", "/docs/", "/docs/v(2)"].entries()) {
    expect(
      patterns.filter((pattern) => pattern.test({ pathname })),
      pathname,
    ).toEqual([patterns[i]]);
  }
  expect(patterns.some((pattern) => pattern.test({ pathname: "/docs/v2" }))).toBe(false);
  // The manifest of Netlify takes no `HEAD`, so the function checks the method itself.
  expect(edge.config.method).toBeUndefined();
  expect(Object.keys(edge.config.header)).toEqual(["Accept"]);
  expect(matchesAccept(edge.config.header.Accept!)).toBe(true);

  const fetch = vi.fn(
    async (_url: URL, _init?: RequestInit) =>
      new Response("# Guide\n", { headers: { "Content-Type": "text/markdown; charset=utf-8" } }),
  );
  vi.stubGlobal("fetch", fetch);
  onTestFinished(() => void vi.unstubAllGlobals());
  const response = await edge.default(
    new Request("https://docs.example.com/docs/guide", { headers: { Accept: "text/markdown" } }),
  );
  expect(String(fetch.mock.calls[0]![0])).toBe("https://docs.example.com/docs/guide.md");
  expect(new Headers(fetch.mock.calls[0]![1]!.headers).get("Accept")).toBe("text/markdown");
  expect(response!.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  expect(response!.headers.get("Vary")).toBe("Accept");
  expect(response!.headers.get("Cache-Control")).toBe("private");
  expect(await response!.text()).toBe("# Guide\n");

  // A `HEAD` gets the headers of the other file, and another method passes on to the page.
  const head = await edge.default(
    new Request("https://docs.example.com/docs/guide", {
      method: "HEAD",
      headers: { Accept: "text/markdown" },
    }),
  );
  expect(fetch.mock.calls[1]![1]!.method).toBe("HEAD");
  expect(head!.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  const post = new Request("https://docs.example.com/docs/guide", {
    method: "POST",
    headers: { Accept: "text/markdown" },
  });
  expect(await edge.default(post)).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
});

describe("a site under a base path built for each platform, whose generated pages have their Markdown", () => {
  let root: string;
  beforeAll(async () => {
    root = await createProject({
      "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
      "content/guide.md": "---\ntitle: Guide\n---\n\nRead this.\n",
      // A custom page without a `markdown` function has no Markdown, so it keeps its HTML.
      "src/pages/about.vue": "<template><main>About</main></template>\n",
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({ base: "/docs/", plugins: [vuesho()] });
`,
    });
    build(root);
    build(root, { NITRO_PRESET: "vercel" });
    build(root, { NITRO_PRESET: "netlify" });
  }, 600_000);
  afterAll(() => rm(root, { recursive: true, force: true }));

  test("the Node server answers a generated page with its Markdown for `Accept: text/markdown`, and with its HTML for a browser", async () => {
    const url = await listen([path.join(root, ".output/server/index.mjs")]);
    const get = (pathname: string, accept: string) =>
      fetch(new URL(pathname, url), { headers: { Accept: accept } });
    // The page is a file of the build, which the static handler of Nitro serves.
    expect(existsSync(path.join(root, ".output/public/guide/index.html"))).toBe(true);

    const agent = await get("/docs/guide", "text/markdown");
    expect(agent.status).toBe(200);
    expect(agent.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(agent.headers.get("vary")).toMatch(/\bAccept\b/);
    expect(agent.headers.get("cache-control")).toBe("private");
    expect(await agent.text()).toBe(
      readFileSync(path.join(root, ".output/public/guide.md"), "utf8"),
    );
    // The root of the site has its Markdown at `/index.md`.
    expect(await (await get("/docs/", "text/markdown")).text()).toContain("# Home");

    const browser = await get(
      "/docs/guide",
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    );
    expect(browser.headers.get("content-type")).toContain("text/html");
    expect(browser.headers.get("vary")).toMatch(/\bAccept\b/);
    // A browser checks the file with the server on each use, and a shared cache may keep it.
    expect(browser.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(await browser.text()).toContain("Read this.");

    const about = await get("/docs/about", "text/markdown");
    expect(about.headers.get("content-type")).toContain("text/html");
    // The Markdown at its own URL is the file, which caches may keep for every reader.
    const file = await get("/docs/guide.md", "text/markdown");
    expect(file.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  });

  test("the output for Vercel routes a request whose `Accept` names Markdown to the Markdown of the page, before its files", () => {
    const output = path.join(root, ".vercel/output");
    expect(existsSync(path.join(output, "static/docs/guide.md"))).toBe(true);
    const { routes } = JSON.parse(readFileSync(path.join(output, "config.json"), "utf8")) as {
      routes: { src?: string; dest?: string; handle?: string; has?: { value: string }[] }[];
    };
    const rewrite = (pathname: string) =>
      routes.find((route) => route.has && new RegExp(route.src!).test(pathname));
    const guide = rewrite("/docs/guide")!;
    expect(guide.dest).toBe("$1.md");
    expect(matchesAccept(guide.has![0]!.value)).toBe(true);
    expect(rewrite("/docs/")!.dest).toBe("$1/index.md");
    expect(rewrite("/docs/about")).toBeUndefined();
    const filesystem = routes.findIndex((route) => route.handle === "filesystem");
    expect(routes.indexOf(guide)).toBeLessThan(filesystem);
  });

  test("the output for Netlify has an edge function for the generated pages with their Markdown, on the header", async () => {
    expect(existsSync(path.join(root, "dist/docs/guide.md"))).toBe(true);
    const file = path.join(root, ".netlify/v1/edge-functions/vuesho-negotiation.mjs");
    const { config } = (await import(pathToFileURL(file).href)) as {
      config: { path: string[]; header: Record<string, string> };
    };
    expect(config.path.toSorted()).toEqual(["/docs/", "/docs/guide"]);
    expect(matchesAccept(config.header.Accept!)).toBe(true);
  });
});

describe("a static site under a base path built for Vercel and Netlify, whose host answers with the Markdown of a page", () => {
  let root: string;
  beforeAll(async () => {
    root = await createProject({
      "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
      "content/guide.md": "---\ntitle: Guide\n---\n\nRead this.\n",
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({ base: "/docs/", plugins: [vuesho()], nitro: { static: true } });
`,
    });
    build(root, { NITRO_PRESET: "vercel" });
    build(root, { NITRO_PRESET: "netlify" });
  }, 600_000);
  afterAll(() => rm(root, { recursive: true, force: true }));

  test("Vercel's static output has no function, and routes `Accept: text/markdown` to the Markdown of the page", () => {
    const output = path.join(root, ".vercel/output");
    expect(existsSync(path.join(output, "functions"))).toBe(false);
    const { routes } = JSON.parse(readFileSync(path.join(output, "config.json"), "utf8")) as {
      routes: { src?: string; dest?: string; has?: { value: string }[] }[];
    };
    const guide = routes.find((route) => route.has && new RegExp(route.src!).test("/docs/guide"));
    expect(guide?.dest).toBe("$1.md");
    expect(matchesAccept(guide!.has![0]!.value)).toBe(true);
  });

  test("Netlify's static output has no function, and its edge function answers the header", async () => {
    expect(existsSync(path.join(root, ".netlify/v1/functions"))).toBe(false);
    expect(existsSync(path.join(root, "dist/docs/guide.md"))).toBe(true);
    const file = path.join(root, ".netlify/v1/edge-functions/vuesho-negotiation.mjs");
    const { config } = (await import(pathToFileURL(file).href)) as {
      config: { path: string[]; header: Record<string, string> };
    };
    expect(config.path.toSorted()).toEqual(["/docs/", "/docs/guide"]);
  });
});

test(
  "on a site with an audience, whose server keeps the files it generated, the Node server answers a generated page with its Markdown",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      // A custom page, which the build generates, with Markdown of its own.
      "src/pages/notes.vue": `<script setup lang="ts">
import { definePage } from "vuesho/client";

definePage({ data: { title: "Notes" } });
defineOptions({ markdown: () => "Notes for everyone." });
</script>

<template><main>Notes</main></template>
`,
      "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
      "vuesho.config.ts": `import { createSite, llmsPlugin } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();
const { files } = docs.toSource();

export default createSite({
  files: () => files,
  audience: {
    cookies: ["role"],
    get: (request) => (request.headers.get("cookie")?.includes("role=staff") ? "staff" : undefined),
  },
}).plugins(llmsPlugin());
`,
    });
    build(root);
    // A host would serve them before the server, to a reader with an audience too.
    expect(existsSync(path.join(root, ".output/public/notes/index.html"))).toBe(false);
    expect(existsSync(path.join(root, ".output/public/notes.md"))).toBe(false);

    const url = await listen([path.join(root, ".output/server/index.mjs")]);
    const agent = await fetch(new URL("/notes", url), { headers: { Accept: "text/markdown" } });
    expect(agent.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(agent.headers.get("vary")).toMatch(/\bAccept\b/);
    expect(agent.headers.get("cache-control")).toBe("private");
    expect(await agent.text()).toContain("Notes for everyone.");
    const browser = await fetch(new URL("/notes", url), { headers: { Accept: "text/html" } });
    expect(browser.headers.get("content-type")).toContain("text/html");
    expect(browser.headers.get("vary")).toMatch(/\bAccept\b/);
  },
);
