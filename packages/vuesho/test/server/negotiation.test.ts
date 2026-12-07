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
  const cloudflare = await buildFor("cloudflare-module", negotiated);
  expect(cloudflare.options.cloudflare?.wrangler?.assets?.run_worker_first).toEqual(["/guide"]);
  expect((await buildFor("node-server", negotiated)).options.cloudflare).toBeUndefined();
  const staticCloudflare = await buildFor("cloudflare-module", negotiated, { static: true });
  expect(staticCloudflare.options.cloudflare).toBeUndefined();
  expect(staticCloudflare.options.plugins).toEqual([]);
  const github = await buildFor("github-pages", negotiated, { static: true });
  expect(github.options.plugins).toEqual([]);
  expect(github.options.vercel?.config?.routes).toBeUndefined();
  expect((await buildFor("node-server", [])).options.plugins).toEqual([]);
});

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

  const empty = (dir: string) => writeFileSync(path.join(dir, "public/index.html"), "");
  const azure = await buildFor("azure-swa", [], { files, beforeCompiled: empty });
  expect(azure.options.azure?.config?.routes).toEqual([
    { route: "/", rewrite: "/index.html" },
    { route: "/index.html" },
    { route: "/guide", rewrite: "/guide.html" },
    { route: "/api", rewrite: "/api/index.html" },
  ]);
  expect(readFileSync(path.join(azure.dir, "public/index.html"), "utf8")).toBe("/");
  const own = { route: "/guide", redirect: "/start" };
  const partial = await buildFor("azure-swa", [], {
    files: files.slice(1),
    azure: { config: { routes: [own] } },
  });
  expect(partial.options.azure?.config?.routes).toEqual([
    own,
    { route: "/api", rewrite: "/api/index.html" },
  ]);
  const based = await buildFor("azure-swa", [], {
    files,
    baseURL: "/docs/",
    beforeCompiled: empty,
  });
  expect(based.options.azure).toBeUndefined();
});

test("on Netlify, the edge function runs for a request whose header matches only, and answers it with the other file, with `Vary` and `Cache-Control: private`", async () => {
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
  const patterns = edge.config.path.map((pathname) => new URLPattern({ pathname }));
  for (const [i, pathname] of ["/docs/guide", "/docs/", "/docs/v(2)"].entries()) {
    expect(
      patterns.filter((pattern) => pattern.test({ pathname })),
      pathname,
    ).toEqual([patterns[i]]);
  }
  expect(patterns.some((pattern) => pattern.test({ pathname: "/docs/v2" }))).toBe(false);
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
    expect(existsSync(path.join(root, ".output/public/guide/index.html"))).toBe(true);

    const agent = await get("/docs/guide", "text/markdown");
    expect(agent.status).toBe(200);
    expect(agent.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(agent.headers.get("vary")).toMatch(/\bAccept\b/);
    expect(agent.headers.get("cache-control")).toBe("private");
    expect(await agent.text()).toBe(
      readFileSync(path.join(root, ".output/public/guide.md"), "utf8"),
    );
    expect(await (await get("/docs/", "text/markdown")).text()).toContain("# Home");

    const browser = await get(
      "/docs/guide",
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    );
    expect(browser.headers.get("content-type")).toContain("text/html");
    expect(browser.headers.get("vary")).toMatch(/\bAccept\b/);
    expect(browser.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(await browser.text()).toContain("Read this.");

    const about = await get("/docs/about", "text/markdown");
    expect(about.headers.get("content-type")).toContain("text/html");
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
