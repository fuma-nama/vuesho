import { existsSync, readFileSync, realpathSync, symlinkSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, onTestFinished, test } from "vitest";
import { build, listFiles, listen, runVuesho } from "@vuesho/testing/cli";
import { createProject, writeProject } from "@vuesho/testing/project";

// These tests run the binary from the build of the package, as a site runs it, so `pnpm build` must run first.
test(
  "`vuesho build` compiles a site with only its pages for production, without `NODE_ENV` set",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
      "src/pages/about.vue": '<template><p v-if="false">Hidden</p></template>\n',
    });
    const env = { ...process.env };
    delete env.NODE_ENV;
    const { status, log } = runVuesho(["build", root], { env });
    expect(status, log).toBe(0);
    // The default config lists the recommended preset without the plugins that need `site.baseUrl`, so nothing warns.
    expect(log).not.toContain("[Vuesho]");
    expect(existsSync(path.join(root, ".output/public/llms.txt"))).toBe(true);
    // Vue's warnings and the ids of hot updates are code of development, which a production build leaves out. The chunks
    // of the pages of the content are in a folder of their own.
    const assets = listFiles(path.join(root, ".output/public/assets"));
    const pages = listFiles(path.join(root, ".output/public/_vuesho/m"));
    expect(assets.filter((file) => path.basename(file).startsWith("about-"))).toHaveLength(1);
    expect(pages.map((file) => path.basename(file))).toEqual([expect.stringMatching(/^index-/)]);
    for (const file of [...assets, ...pages].filter((file) => file.endsWith(".js"))) {
      const code = readFileSync(file, "utf8");
      expect(code, file).not.toContain("[Vue warn]");
      expect(code, file).not.toContain("__hmrId");
    }
  },
);

test(
  "`vuesho prepare` writes the files that editors and the type check read, without a build or a server",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs();
const blog = defineCollections({ type: "doc", dir: "blog", components: "src/components/blog" });
export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "blog" }) });
`,
      "content/index.md": "---\ntitle: Home\n---\n",
      "blog/hello.md": "---\ntitle: Hello\n---\n",
      "src/components/blog/Note.vue": "<template><i /></template>\n",
    });
    const { status, log } = runVuesho(["prepare", root]);
    expect(status, log).toBe(0);
    expect(existsSync(path.join(root, ".output"))).toBe(false);
    expect(existsSync(path.join(root, "node_modules/.vuesho/json-schema/blog.json"))).toBe(true);
    const written = JSON.parse(
      readFileSync(path.join(root, "node_modules/.vuesho/page-components.json"), "utf8"),
    );
    expect(written).toMatchObject({
      Callout: { from: "vuesho/components", export: "Callout" },
      Note: {
        from: path.join(realpathSync(root), "src/components/blog/Note.vue"),
        export: "default",
      },
    });
  },
);

// A hook of Node that fails to find `typescript`, as on a site without it, in the process and its workers.
const WITHOUT_TYPESCRIPT = `data:text/javascript,${encodeURIComponent(
  'import { registerHooks } from "node:module"; registerHooks({ resolve(specifier, context, next) { if (/^typescript(\\/|$)/.test(specifier)) throw Object.assign(new Error(`Cannot find module "${specifier}"`), { code: "MODULE_NOT_FOUND" }); return next(specifier, context); } });',
)}`;

// Vue's compiler needs TypeScript for a props type imported from another file, which the components of the UI have, so
// the UI ships compiled. A component of the site with such a type needs it, as Vue documents.
test(
  "`vuesho build` renders each include as a component of its own, in the browser's build and the server's",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "content/index.md":
        '---\ntitle: Home\n---\n\n<include label="one">./_part.md</include>\n\n<include label="two">./_part.md</include>\n',
      "content/_part.md":
        '<script setup lang="ts">\ndefineProps<{ label: string }>();\n</script>\n\n## Part {{ label }}\n\n<div class="part">{{ label }}</div>\n\n<style scoped>\n.part { color: red; }\n</style>\n',
    });
    const { status, log } = runVuesho(["build", root]);
    expect(status, log).toBe(0);
    const html = readFileSync(path.join(root, ".output/public/index.html"), "utf8");
    expect(html).toContain('<a data-card href="#part-one"><!--[-->Part one<!--]--></a>');
    expect(html).toContain('<a data-card href="#part-two"><!--[-->Part two<!--]--></a>');
    expect(html).toMatch(/<div class="part" data-v-\w+>two<\/div>/);
  },
);

test("a site without TypeScript builds with the UI", { timeout: 120_000 }, async () => {
  const env = { ...process.env, NODE_OPTIONS: `--import=${WITHOUT_TYPESCRIPT}` };
  const root = await writeProject({
    "content/index.md": '---\ntitle: Home\n---\n\n<Callout title="Note">Hello.</Callout>\n',
  });
  const { status, log } = runVuesho(["build", root], { env });
  expect(status, log).toBe(0);
  expect(readFileSync(path.join(root, ".output/public/index.html"), "utf8")).toContain("Hello.");

  // The hook works: a component of the site whose props type is imported needs TypeScript.
  const typed = await writeProject({
    "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
    "src/pages/about.vue":
      '<script setup lang="ts">\nimport type { Props } from "./_props";\ndefineProps<Props>();\n</script>\n<template><p>About</p></template>\n',
    "src/pages/_props.ts": "export interface Props { title?: string }\n",
  });
  const failed = runVuesho(["build", typed], { env });
  expect(failed.status).not.toBe(0);
  expect(failed.log).toContain("Failed to load TypeScript");
});

test(
  "`vuesho run` starts the site and runs a script that reads it, with its compiled pages and its config",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject(
      {
        "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
        "content/guide.md": "---\ntitle: Guide\n---\n\n## Setup\n\nRun it.\n",
        "scripts/pages.ts": `import { getSiteContext } from "vuesho/config";

const ctx = getSiteContext();
for (const page of ctx.getPages()) console.log("page", page.url);
console.log((await ctx.getPageMarkdown("/guide"))?.replaceAll("\\n", "|"));
console.log("render", ctx.getPageRender("/guide"));
`,
        // The script reads the rules of Nitro's config, as development does.
        "nitro.config.ts": 'export default { routeRules: { "/guide": { prerender: false } } };\n',
        "scripts/runtime.ts":
          'import { useRuntimeConfig } from "nitro/runtime-config";\nconsole.log(useRuntimeConfig());\n',
      },
      undefined,
      ["nitro"],
    );
    // The script's path is from the folder the command runs in, and the root of the site follows it.
    const { status, log } = runVuesho(["run", "pages.ts", root], {
      cwd: path.join(root, "scripts"),
    });
    expect(status, log).toBe(0);
    expect(log).toContain("page /guide\npage /\n");
    expect(log).toContain("# Guide||## Setup [#setup]||Run it.");
    expect(log).toContain("render dynamic");
    // Nitro's runtime has no server to run in.
    const runtime = runVuesho(["run", "scripts/runtime.ts"], { cwd: root });
    expect(runtime.status).toBe(1);
    expect(runtime.log).toContain(
      '"scripts/runtime.ts" imports "nitro/runtime-config", a module of Nitro\'s runtime, which `vuesho run` runs without: read a value of the deployment from `process.env`',
    );
    // An error of the script has its file and line.
    await writeFile(
      path.join(root, "scripts/throws.ts"),
      "const pages: { text: string }[] = [];\nconsole.log(pages[0]!.text);\n",
    );
    const thrown = runVuesho(["run", "scripts/throws.ts"], { cwd: root });
    expect(thrown.status).toBe(1);
    expect(thrown.log).toContain("TypeError");
    expect(thrown.log).toMatch(/scripts\/throws\.ts:2:\d+/);
    const missing = runVuesho(["run"], { cwd: root });
    expect(missing.status).toBe(1);
    expect(missing.log).toContain("`vuesho run` needs the path of a script");
  },
);

// The build generates the files without Nitro, whose runtime would give its stubs, like an empty runtime config.
test(
  "an import of Nitro's runtime fails the generation, naming the file and the fix, and a dynamic one on demand builds",
  { timeout: 120_000 },
  async () => {
    const config = (route: string) => `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
${route.includes("await import") ? "" : 'import { useRuntimeConfig } from "nitro/runtime-config";\n'}
const docs = defineDocs();

export default createSite(docs.toSource()).plugins({
  name: "site:config",
  routes({ createApi }) {
    ${route}
  },
});
`;
    const root = await writeProject(
      {
        "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
        "vuesho.config.ts": config(
          'createApi({ path: "/config.json", render: "static", GET: () => Response.json(useRuntimeConfig()) });',
        ),
        "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({ plugins: [vuesho()], nitro: { runtimeConfig: { apiKey: "from-config" } } });
`,
      },
      undefined,
      ["nitro"],
    );
    const failed = runVuesho(["build", root]);
    expect(failed.status).not.toBe(0);
    expect(failed.log).toContain(
      '"vuesho.config.ts" imports "nitro/runtime-config", a module of Nitro\'s runtime, which the generation of the files runs without',
    );
    expect(existsSync(path.join(root, ".output/public/config.json"))).toBe(false);

    await writeFile(
      path.join(root, "vuesho.config.ts"),
      config(`createApi({
      path: "/api/config",
      GET: async () => {
        const { useRuntimeConfig } = await import("nitro/runtime-config");
        return Response.json(useRuntimeConfig().apiKey);
      },
    });`),
    );
    build(root);
    const url = await listen([path.join(root, ".output/server/index.mjs")]);
    expect(await (await fetch(new URL("/api/config", url))).json()).toBe("from-config");
  },
);

// One site for the cases of a build whose config they share. It reads a file by a path relative to its root, leaves a
// timer running, writes a file from a \`build\` hook, has public files, and lists the recommended preset.
describe("`vuesho build` of a site with a config, public files and the recommended preset", () => {
  let root: string;
  let out: string;
  let result: ReturnType<typeof runVuesho>;
  beforeAll(async () => {
    root = await createProject({
      "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
      "content/image.md": "---\ntitle: Image\n---\n\n![A square](/square.svg)\n",
      "greeting.txt": "Hi from the root",
      "public/square.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>\n',
      "public/hello.txt": "hello",
      // It sits at the path of the route that serves robots.txt, so the test sees which one wins.
      "public/robots.txt": "User-agent: *\nDisallow: /\n",
      "vuesho.config.ts": `import { appendFileSync, readFileSync } from "node:fs";
import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();
const greeting = readFileSync("greeting.txt", "utf8");

export default createSite(docs.toSource()).plugins(
  {
    name: "site:build",
    // Each start of the site adds a line.
    init() {
      appendFileSync("starts.log", "start\\n");
    },
    routes() {
      setInterval(() => {}, 1000);
    },
    async build({ files, emitFile }) {
      await emitFile("greeting.txt", greeting);
      await emitFile(
        "order.json",
        JSON.stringify({
          public: files.some((file) => file.file === "hello.txt"),
          client: files.some((file) => /^assets\\/entry-client-.*\\.js$/.test(file.file)),
        }),
      );
    },
  },
  recommendedPreset(),
);
`,
    });
    // The root is relative to the folder the command runs in. A build takes seconds, so a process that the timer keeps
    // alive is stopped and fails the test.
    result = runVuesho(["build", path.basename(root)], {
      cwd: path.dirname(root),
      timeout: 90_000,
    });
    out = path.join(root, ".output/public");
    return () => rm(root, { recursive: true, force: true });
  }, 120_000);

  test("`vuesho build` ends with what the code of the site leaves running", () => {
    expect(result.signal, "the build didn't end").toBe(null);
    expect(result.status, result.log).toBe(0);
    expect(existsSync(path.join(out, "index.html"))).toBe(true);
  });

  test("the build starts the site once", () => {
    expect(readFileSync(path.join(root, "starts.log"), "utf8")).toBe("start\n");
  });

  test("`vuesho build <root>` runs in the root of the site, so the config reads a file by a relative path", () => {
    expect(readFileSync(path.join(out, "greeting.txt"), "utf8")).toBe("Hi from the root");
  });

  test("a `build` hook runs once the client build and the public files are in the output", () => {
    expect(JSON.parse(readFileSync(path.join(out, "order.json"), "utf8"))).toEqual({
      public: true,
      client: true,
    });
  });

  test("a public file wins over the route at its path", () => {
    expect(readFileSync(path.join(out, "robots.txt"), "utf8")).toBe("User-agent: *\nDisallow: /\n");
  });

  // Reka UI is bundled into the server, since Node would walk its hundreds of modules again for each page the
  // generation imports.
  test("the built server bundles Reka UI rather than importing it", () => {
    const server = listFiles(path.join(root, "node_modules/.nitro/vite/services/ssr")).filter(
      (file) => /\.m?js$/.test(file),
    );
    const code = server.map((file) => readFileSync(file, "utf8"));
    expect(code.some((text) => text.includes("reka-ui@"))).toBe(true);
    for (const [i, text] of code.entries())
      expect(/\bfrom\s*["']reka-ui["']/.test(text), server[i]).toBe(false);
  });

  /** The files of the scripts that a page loads first. */
  const initialScripts = (page: string) => {
    const html = readFileSync(path.join(out, page), "utf8");
    const hrefs = [
      ...html.matchAll(/<(?:script type="module" src|link rel="modulepreload" href)="([^"]+)"/g),
    ].map((match) => path.join(out, match[1]!));
    expect(hrefs.length).toBeGreaterThan(0);
    return hrefs;
  };

  // The parser of search results renders their Markdown with markdown-it, which it imports. It belongs in the chunks the
  // search dialog loads, not in those a page loads first. It reads the bodies of a table, as no other module of a page
  // does.
  test("the renderer of search results loads with the search dialog, not with the page", () => {
    const parser = (file: string) => readFileSync(file, "utf8").includes(".tBodies");
    expect(listFiles(path.join(out, "assets")).some(parser)).toBe(true);
    for (const file of initialScripts("index.html")) expect(parser(file), file).toBe(false);
  });

  test("a page loads the code of `Image` only when it renders an image", () => {
    // A text of an error of `Image` in the browser.
    const image = (file: string) => readFileSync(file, "utf8").includes("whole number of pixels");
    expect(initialScripts("image/index.html").some(image)).toBe(true);
    expect(initialScripts("index.html").some(image)).toBe(false);
  });

  // The app hydrates a page once its layout loads, so a layout that the app imports only once it starts costs a round
  // trip.
  test("a page in the docs layout of the default theme loads the code of the layout with the page", () => {
    // The id of the container of the docs layout.
    const docs = (file: string) => readFileSync(file, "utf8").includes("nd-docs-layout");
    expect(initialScripts("index.html").some(docs)).toBe(true);
  });
});

test(
  "`vuesho build` through a symlinked root: the files of pages are from the root, and a page links to the file of a page of another source",
  { timeout: 120_000 },
  async () => {
    const real = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nSee [b](../docs/b.md).\n",
      "docs/b.md": "B.\n",
      "vuesho.config.ts": `import path from "node:path";
import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();
// A source read when the site starts, whose file is a path the server resolves from its working folder.
const more = {
  baseDir: "more",
  files: [
    {
      type: "page",
      path: "b.md",
      absolutePath: path.resolve("docs/b.md"),
      data: { title: "B", html: "<p>B.</p>" },
    },
  ],
};

export default createSite({ docs: docs.toSource(), more }).plugins(
  { name: "more", getPageBody: (page) => page.data.html && { html: page.data.html } },
  {
    name: "site:files",
    async build({ emitFile }) {
      const pages = await Promise.all(this.getPages().map(async (page) => [page.url, await this.getPageFile(page)]));
      return emitFile("files.json", JSON.stringify(Object.fromEntries(pages)));
    },
  },
);
`,
    });
    const root = `${real}-link`;
    symlinkSync(real, root);
    onTestFinished(() => rm(root, { force: true }));
    build(root);
    const out = path.join(real, ".output/public");
    expect(JSON.parse(readFileSync(path.join(out, "files.json"), "utf8"))).toEqual({
      "/": "content/index.md",
      "/more/b": "docs/b.md",
    });
    expect(readFileSync(path.join(out, "index.html"), "utf8")).toContain('href="/more/b"');
  },
);

test(
  "`vuesho build` with the Open Graph images: generated with the native build of Takumi, which the server in Node loads",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject(
      {
        "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
        "content/live.md": "---\ntitle: Live\n---\n\nOn demand.\n",
        "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { ogImagePlugin } from "vuesho/og";

const docs = defineDocs();

export default createSite(docs.toSource())
  .plugins(ogImagePlugin())
  .config({ site: { name: "Docs", baseUrl: "https://example.com" } });
`,
        "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: { routeRules: { "/live": { prerender: false } } },
});
`,
      },
      undefined,
      ["takumi-js"],
    );
    build(root);
    const isWebp = (bytes: Uint8Array) =>
      new TextDecoder().decode(bytes.subarray(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.subarray(8, 12)) === "WEBP";
    expect(isWebp(readFileSync(path.join(root, ".output/public/index.webp")))).toBe(true);
    expect(existsSync(path.join(root, ".output/public/live.webp"))).toBe(false);
    // Takumi stays a package next to the server instead of being bundled, since the bundle would get its WebAssembly
    // build.
    const server = path.join(root, ".output/server");
    expect(existsSync(path.join(server, "node_modules/@takumi-rs/core/package.json"))).toBe(true);
    expect(
      listFiles(server).filter((file) => !file.includes("node_modules") && /takumi/.test(file)),
    ).toEqual([]);

    const url = await listen([path.join(server, "index.mjs")]);
    const response = await fetch(new URL("/live.webp", url));
    expect(response.status).toBe(200);
    expect(isWebp(new Uint8Array(await response.arrayBuffer()))).toBe(true);
  },
);

test(
  "`vuesho build` of a site with `static: true` in its Nitro options writes files only, with the Open Graph images and no server",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject(
      {
        "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
        "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({ plugins: [vuesho()], nitro: { static: true } });
`,
        "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { ogImagePlugin } from "vuesho/og";

const docs = defineDocs();

export default createSite(docs.toSource())
  .plugins(ogImagePlugin())
  .config({ site: { name: "Docs", baseUrl: "https://example.com" } });
`,
      },
      undefined,
      ["takumi-js"],
    );
    // Without a preset, Nitro picks its static one.
    build(root, { NITRO_PRESET: "" });
    const info = JSON.parse(readFileSync(path.join(root, ".output/nitro.json"), "utf8"));
    expect(info.preset).toBe("static");
    expect(existsSync(path.join(root, ".output/public/index.webp"))).toBe(true);
    expect(existsSync(path.join(root, ".output/server"))).toBe(false);
    expect(
      listFiles(path.join(root, ".output")).filter((file) => /takumi|\.wasm$/.test(file)),
    ).toEqual([]);
  },
);

test(
  "a collection reads a folder outside the project, like one that the sites of a monorepo share",
  { timeout: 120_000 },
  async () => {
    const workspace = await writeProject({
      "shared/guide.md": "---\ntitle: Guide\n---\n\nShared text.\n",
      "site/vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs({ dir: "../shared" });
export default createSite(docs.toSource());
`,
    });
    const root = path.join(workspace, "site");
    build(root);
    expect(readFileSync(path.join(root, ".output/public/guide/index.html"), "utf8")).toContain(
      "Shared text.",
    );
  },
);
