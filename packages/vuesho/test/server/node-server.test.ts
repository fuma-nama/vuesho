import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { beforeAll, expect, test } from "vitest";
import { build, cli, listen } from "@vuesho/testing/cli";
import { payloadOf } from "../sites";
import { createProject, writeProject } from "@vuesho/testing/project";

// A site installs Vuesho, not its dependencies. pnpm installs `@pierre/highlights` next to the package, so the server
// of the site reaches it only through Vuesho, from a route and from the build.
const files: Record<string, string> = {
  "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
  // A page whose URL escapes a character that h3 gives a request unescaped.
  "content/a@b.md": "---\ntitle: At\n---\n\nAt.\n",
  // A page with params and without `staticParams` renders on demand. The server renders the component of its `icon` to
  // HTML, as it renders the icons of the page tree.
  "src/pages/greet/[name].vue": `<script setup>
import { h } from "vue";
import { definePage, usePage } from "vuesho/client";
definePage({
  data: ({ params }) => ({ title: \`Hello \${params.name}\`, icon: () => h("svg", { class: "page-icon" }) }),
});
const page = usePage();
</script>

<template><p class="greeting">Hello {{ page.params.name }}</p></template>
`,
  "src/pages/broken/[id].vue": `<script setup>
throw new Error("broken");
</script>

<template><p>Never</p></template>
`,
  // A page rendered on demand whose props differ on every render, which a \`cache\` rule keeps.
  "src/pages/clock/[id].vue": `<script setup>
import { definePage } from "vuesho/client";
definePage({ props: () => ({ value: String(Math.random()) }) });
defineProps({ value: String });
</script>

<template><p class="clock">{{ value }}</p></template>
`,
  "data/notice.txt": "Read in the build",
  // A file without an extension, and an HTML file of the site's own, which keep their URLs, unlike a page.
  "public/.well-known/apple-app-site-association": '{"applinks":{}}',
  "public/legacy/index.html": "<p>Legacy</p>",
  "data/cover.bin": "Bytes \u00e9",
  "vuesho.config.ts": `import { readFileSync } from "node:fs";
import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { highlightCode } from "vuesho/highlight";

const docs = defineDocs();
// A top-level await, like that of a config that awaits a source. With it, the lazy import of \`vue/server-renderer\`,
// which renders the icon of a page, gets a chunk of its own in the bundle of the server. That chunk has
// \`renderToString\` only when the bundle has Vue's builds for bundlers (\`vueBuilds()\` of \`src/vite/nitro.ts\`).
const lang = await Promise.resolve("ts");
const highlight = () => highlightCode("const answer = 42;", { lang });
// Files that the built server reads from its output, which the plugin names in \`serverFiles\`.
const notice = readFileSync("data/notice.txt", "utf8");
const cover = readFileSync("data/cover.bin");

// Varies its responses on \`Accept\`, as Markdown for agents does, and gives the pages rendered on demand under
// \`/greet/\` and the echo route the nonce of a Content Security Policy, on a request made from the server's with
// \`new Request()\`. Its route rules redirect paths of the site and set headers, under those of \`nitro.config.ts\`.
const policy = "script-src 'nonce-abc' 'strict-dynamic'";
const vary = {
  name: "site:vary",
  nitro: {
    routeRules: {
      "/moved": { redirect: "/greet/moved" },
      "/renamed": { redirect: "/greet/plugin" },
      "/api/**": { headers: { "x-api": "plugin", "x-plugin": "1" } },
    },
  },
  middleware: {
    async handle(request, next) {
      let passed = request;
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/docs/greet/") || pathname === "/docs/api/echo") {
        passed = new Request(request);
        passed.headers.set("Content-Security-Policy", policy);
      }
      const response = await next(passed);
      const { status, statusText, headers } = response;
      const out = new Response(response.body, { status, statusText, headers });
      out.headers.append("Vary", "Accept");
      return out;
    },
    varies: ["Accept"],
  },
};

export default createSite(docs.toSource()).plugins(vary, {
  name: "site:highlight",
  serverFiles: () => ["data/notice.txt", "data/cover.bin"],
  routes({ createApi }) {
    createApi({ path: "/api/highlight", GET: async () => new Response((await highlight()).html) });
    createApi({ path: "/api/notice", GET: () => new Response(notice) });
    createApi({ path: "/api/cover", GET: () => new Response(cover) });
    createApi({
      path: "/api/echo",
      POST: async (request) =>
        new Response(\`\${request.runtime?.name} \${request.headers.get("Content-Security-Policy")} \${await request.text()}\`),
    });
  },
  async build({ emitFile }) {
    await emitFile("highlighted.html", (await highlight()).html);
  },
});
`,
  "nitro.config.ts": `export default {
  routeRules: {
    "/renamed": { redirect: "/docs/greet/site" },
    "/api/**": { headers: { "x-api": "site" } },
  },
};
`,
  "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  base: "/docs/",
  plugins: [vuesho()],
  nitro: {
    compressPublicAssets: true,
    routeRules: {
      "/clock/**": { cache: { maxAge: 60 } },
      "/remote": { prerender: false },
      "/**": { headers: { "x-frame-options": "DENY" } },
    },
  },
});
`,
};

let root: string;
// A site of images in a process of its own, since the build blocks this one, whose `/a.png` is an image of 3 by 2
// pixels. A generated page and a page rendered on demand show it, and the site of images stops once the build is done.
let image: string;
beforeAll(async () => {
  const png = path.resolve(import.meta.dirname, "../fixtures/image.png");
  const images = spawn(process.execPath, [
    "-e",
    `const png = require("node:fs").readFileSync(${JSON.stringify(png)});
const server = require("node:http")
  .createServer((request, response) => (request.url === "/a.png" ? response.end(png) : response.writeHead(404).end()))
  .listen(0, "127.0.0.1", () => console.log(server.address().port));`,
  ]);
  const port = await new Promise<string>((resolve) =>
    images.stdout.once("data", (data) => resolve(String(data).trim())),
  );
  image = `http://127.0.0.1:${port}/a.png`;
  const page = (title: string) => `---\ntitle: ${title}\n---\n\n![A](${image})\n`;
  try {
    root = await createProject({
      ...files,
      "content/image.md": page("Image"),
      "content/remote.md": page("Remote"),
    });
    build(root);
  } finally {
    images.kill();
  }
  return () => rm(root, { recursive: true, force: true });
}, 120_000);

const server = () => listen([path.join(root, ".output/server/index.mjs")]);

test("the build generates a file with a dependency of Vuesho that the server loads in Node", () => {
  expect(readFileSync(path.join(root, ".output/public/highlighted.html"), "utf8")).toContain(
    "--shiki-light:",
  );
});

test("the Node server renders a page on demand under the base path, with the icon of its data, and a route with a dependency of Vuesho", async () => {
  const url = await server();
  const page = await fetch(new URL("/docs/greet/vue", url));
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain("<title>Hello vue</title>");
  expect(html).toContain('<p class="greeting">Hello vue</p>');
  expect(payloadOf(html).loaded["/_vuesho/pages/greet/vue.json"]).toMatchObject({
    pageData: { icon: '<svg class="page-icon"></svg>' },
  });
  const highlighted = await fetch(new URL("/docs/api/highlight", url));
  expect(highlighted.status).toBe(200);
  expect(await highlighted.text()).toBe(
    readFileSync(path.join(root, ".output/public/highlighted.html"), "utf8"),
  );
});

test("the server reads the files of `serverFiles` from its output, without the project", async () => {
  await rm(path.join(root, "data"), { recursive: true });
  const url = await server();
  expect(await (await fetch(new URL("/docs/api/notice", url))).text()).toBe("Read in the build");
  const cover = await (await fetch(new URL("/docs/api/cover", url))).arrayBuffer();
  expect(new Uint8Array(cover)).toEqual(new TextEncoder().encode("Bytes \u00e9"));
});

test("a page receives the size of an image of another site that the build read, generated or rendered on demand", async () => {
  const tag = (html: string) =>
    [...html.matchAll(/<img [^>]*>/g)].find(([each]) => each.includes(image))?.[0];
  // A server preset writes a page as `image/index.html`, since its server would serve `image.html` at a second URL.
  const generated = readFileSync(path.join(root, ".output/public/image/index.html"), "utf8");
  expect(tag(generated)).toMatch(/ width="3" height="2"/);
  // The site of images is gone, so the server has the size from its bundle.
  const url = await server();
  const html = await (await fetch(new URL("/docs/remote", url))).text();
  expect(tag(html)).toMatch(/ width="3" height="2"/);
});

test("a page that is missing answers 404 under a header rule, through a middleware that copies the response", async () => {
  const url = await server();
  const response = await fetch(new URL("/docs/nope", url), { headers: { Accept: "text/html" } });
  expect(response.status).toBe(404);
  expect(response.headers.get("x-frame-options")).toBe("DENY");
});

test("the Node server redirects the other spelling of a generated page, and revalidates the files it serves, compressed", async () => {
  const url = await server();
  const get = (path: string, headers?: HeadersInit) =>
    fetch(new URL(path, url), { redirect: "manual", headers });
  for (const other of ["/docs/image/", "/docs/image/index.html"]) {
    const response = await get(other);
    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe("/docs/image");
  }
  const home = await get("/docs");
  expect(home.status).toBe(308);
  expect(home.headers.get("Location")).toBe("/docs/");
  // A request of the URL of a page gets the page, whatever characters h3 unescapes.
  for (const at of ["/docs/a@b", "/docs/a%40b"]) expect((await get(at)).status).toBe(200);
  const file = await get("/docs/.well-known/apple-app-site-association/");
  expect(file.status).toBe(200);
  expect(await file.text()).toBe('{"applinks":{}}');
  expect(await (await get("/docs/legacy/")).text()).toBe("<p>Legacy</p>");
  const page = await get("/docs/image", { "Accept-Encoding": "br" });
  expect(page.status).toBe(200);
  expect(page.headers.get("Content-Encoding")).toBe("br");
  expect(page.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
  // The data of the page names the entry of the app of its build.
  const data = await (await get("/docs/_vuesho/pages/image.json")).json();
  expect(data.build).toMatch(/^\/docs\/assets\/entry-client-[\w-]+\.js$/);
  // A chunk keeps its own rule, which a browser caches for a year.
  const chunk = await get(data.build);
  expect(chunk.headers.get("Cache-Control")).toContain("immutable");
});

test("a route rule of a plugin applies on the server, with the base path in its target", async () => {
  const url = await server();
  const response = await fetch(new URL("/docs/moved", url), { redirect: "manual" });
  expect(response.status).toBe(307);
  expect(response.headers.get("Location")).toBe("/docs/greet/moved");
});

test("a route rule of `nitro.config.ts` wins over a plugin's, one field at a time", async () => {
  const url = await server();
  const response = await fetch(new URL("/docs/renamed", url), { redirect: "manual" });
  expect(response.status).toBe(307);
  expect(response.headers.get("Location")).toBe("/docs/greet/site");
  const api = await fetch(new URL("/docs/api/notice", url));
  expect(api.headers.get("x-api")).toBe("site");
  expect(api.headers.get("x-plugin")).toBe("1");
});

test("a request made from the server's with `new Request()` keeps its body and the fields of srvx", async () => {
  const url = await server();
  const response = await fetch(new URL("/docs/api/echo", url), { method: "POST", body: "Hello" });
  expect(await response.text()).toBe("node script-src 'nonce-abc' 'strict-dynamic' Hello");
});

test("a page rendered on demand puts the nonce of the policy that the middleware gives the request on its scripts", async () => {
  const url = await server();
  const html = await (await fetch(new URL("/docs/greet/vue", url))).text();
  const scripts = [...html.matchAll(/<script[^>]*>/g)].map(([tag]) => tag);
  expect(scripts.length).toBeGreaterThan(1);
  for (const tag of scripts) expect(tag).toContain('nonce="abc"');
});

test("a `cache` rule of a page rendered on demand keeps its HTML, and the data that a navigation loads for it", async () => {
  const url = await server();
  const read = async (path: string) => (await fetch(new URL(path, url))).text();
  const html = await read("/docs/clock/a");
  expect(html).toContain('<p class="clock">');
  expect(await read("/docs/clock/a")).toBe(html);
  const data = await read("/docs/_vuesho/pages/clock/a.json");
  expect(JSON.parse(data)).toMatchObject({ kind: "custom", props: { value: expect.any(String) } });
  expect(await read("/docs/_vuesho/pages/clock/a.json")).toBe(data);
});

test("the Node server answers a reader whose page fails to render with the page of an error, with a 500", async () => {
  const url = await server();
  const response = await fetch(new URL("/docs/broken/1", url), {
    headers: { Accept: "text/html" },
  });
  expect(response.status).toBe(500);
  const html = await response.text();
  expect(html).toContain("Internal Server Error");
  expect(payloadOf(html)).toMatchObject({ fallback: "error" });
  // Another request, like one of a script, keeps Nitro's answer.
  const other = await fetch(new URL("/docs/broken/1", url), { headers: { Accept: "*/*" } });
  expect(other.status).toBe(500);
  expect(other.headers.get("Content-Type")).toContain("application/json");
});

test("`vuesho preview` serves the build: the generated pages and the server", async () => {
  const url = await listen([cli, "preview", root]);
  const home = await fetch(new URL("/docs/", url));
  expect(home.status).toBe(200);
  expect(await home.text()).toBe(
    readFileSync(path.join(root, ".output/public/index.html"), "utf8"),
  );
  const page = await fetch(new URL("/docs/greet/vite", url));
  expect(page.status).toBe(200);
  expect(await page.text()).toContain('<p class="greeting">Hello vite</p>');
});

test(
  "with `autoSubfolderIndex: false`, the Node server redirects the file of a page to the URL of the page",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
      "content/guide.md": "---\ntitle: Guide\n---\n\nRead this.\n",
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: { prerender: { autoSubfolderIndex: false } },
});
`,
    });
    build(root);
    expect(readFileSync(path.join(root, ".output/public/guide.html"), "utf8")).toContain(
      "Read this.",
    );

    const url = await listen([path.join(root, ".output/server/index.mjs")]);
    const file = await fetch(new URL("/guide.html", url), { redirect: "manual" });
    expect(file.status).toBe(308);
    expect(file.headers.get("Location")).toBe("/guide");
    const page = await fetch(new URL("/guide", url), { redirect: "manual" });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Read this.");
  },
);
