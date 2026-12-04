import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBuilder, type PluginOption, type ViteDevServer } from "vite";
import { beforeAll, describe, expect, test } from "vitest";
import type { ModuleFiles } from "../../src/assets/client-build";
import { toPageDataPath } from "../../src/pages/app-data";
import { createSite } from "../../src/site/site";
import vuesho from "../../src/vite";
import { launchBrowser } from "@vuesho/testing/browser";
import { build, listFiles, listen } from "@vuesho/testing/cli";
import { collectionOf } from "../collection";
import { serve } from "@vuesho/testing/serve";
import {
  createProject,
  groupCleanup,
  startDev,
  writeProject,
  type Cleanup,
} from "@vuesho/testing/project";

const pkg = fileURLToPath(new URL("../..", import.meta.url));

test("a page links the stylesheets and modules of the file of its body, its module once, when the render didn't name it, and its data names those the app hasn't loaded", async () => {
  const site = createSite(collectionOf({ "index.md": { title: "Home" } }).toSource()).plugins({
    name: "acme:modules",
    getPageBody: () => ({ file: "src/Acme.vue", load: async () => ({ default: {} }) }),
  });
  const files: Record<string, ModuleFiles> = {
    "app.ts": {
      url: "/assets/app.js",
      css: [{ href: "/assets/app.css" }],
      js: ["/assets/app.js", "/assets/shared.js"],
    },
    "src/Acme.vue": {
      url: "/assets/Acme.js",
      css: [{ href: "/assets/app.css" }, { href: "/assets/Acme.css" }],
      js: ["/assets/Acme.js", "/assets/shared.js", "/assets/acme-part.js"],
    },
  };
  // The page renders without the app, so it names no module.
  const get = serve(site, {
    assets: {
      entry: "/assets/entry.js",
      app: "app.ts",
      getModuleFiles: async (module) => files[module],
    },
  });
  const html = await (await get("/")).text();
  expect(linksOf(html, "stylesheet")).toEqual(["/assets/app.css", "/assets/Acme.css"]);
  expect(linksOf(html, "modulepreload")).toEqual([
    "/assets/Acme.js",
    "/assets/shared.js",
    "/assets/acme-part.js",
    "/assets/app.js",
  ]);
  // A navigation preloads the files of the body with its module, and applies its stylesheets.
  const data = (await (await get(toPageDataPath("/"))).json()) as { body: object };
  expect(data.body).toMatchObject({
    module: "/assets/Acme.js",
    css: ["/assets/Acme.css"],
    js: ["/assets/acme-part.js"],
  });
});

const site: Record<string, string> = {
  "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins({ name: "site:slot", theme: "/src/slot/theme.ts" });
`,
  "src/theme.ts": `import { defineTheme } from "vuesho/theme";
import defaultTheme from "vuesho/theme/default";

export default defineTheme({ extends: defaultTheme, layouts: { post: () => import("./Post.vue") } });
`,
  "src/Post.vue": `<script setup>
defineProps(["page"]);
</script>

<template><article class="post"><component :is="page.Content" /></article></template>

<style>
.post-style { color: navy }
</style>
`,
  "src/slot/theme.ts": `import { defineAsyncComponent } from "vue";

export default { slots: { "page-bottom": defineAsyncComponent(() => import("./Slot.vue")) } };
`,
  "src/slot/Slot.vue": `<template><p class="slot">Slot</p></template>

<style>
.slot-style { color: teal }
</style>
`,
  "content/index.md": `---
title: Home
---

<p :class="$style.home">Home.</p>

<style>
.page-style { color: red }
</style>

<style module>
.home { color: green }
</style>
`,
  "content/other.md": "---\ntitle: Other\n---\n\nOther.\n",
  "content/post.md": "---\ntitle: Post\nlayout: post\n---\n\nPost.\n",
  "content/zoom.md": `---
title: Zoom
---

<ImageZoom src="/a.png" alt="A" width="10" height="10" />
`,
};

/**
 * Writes a project as `writeProject` does. With `linkedContent`, the content folder is a symlink. With `linkedRoot`,
 * the root is reached through a symlink, like `/tmp` on macOS, while Vite names each module by its real path.
 */
async function project(
  files: Record<string, string>,
  cleanup: Cleanup,
  { linkedContent = false, linkedRoot = false } = {},
): Promise<string> {
  const root = await writeProject(
    Object.fromEntries(
      Object.entries(files).map(([name, content]) => [
        linkedContent ? name.replace(/^content\//, "content-files/") : name,
        content,
      ]),
    ),
    cleanup,
  );
  if (linkedContent) symlinkSync(path.join(root, "content-files"), path.join(root, "content"));
  if (!linkedRoot) return root;
  symlinkSync(root, `${root}-link`);
  cleanup(() => rm(`${root}-link`));
  return `${root}-link`;
}

// The first request starts the server of the site, which loads its modules through Vite and starts the site: most of a
// second alone, and seconds under the load of the whole suite, which the setup pays rather than the first test.
const warmUp = async (server: ViteDevServer) =>
  (await fetch(new URL("/", server.resolvedUrls!.local[0]))).text();

const linksOf = (html: string, rel: string) =>
  [...html.matchAll(new RegExp(`<link rel="${rel}" href="([^"]+)"`, "g"))].map((match) =>
    match[1]!.replaceAll("&amp;", "&"),
  );

describe("a build", () => {
  let root: string;
  let out: string;
  beforeAll(async () => {
    expect(existsSync(path.join(pkg, "dist/cli.js")), "build the package first: pnpm build").toBe(
      true,
    );
    const { cleanup, undo } = groupCleanup();
    root = await project(
      {
        ...site,
        // The stylesheets go on a CDN, and the other files stay at the base path.
        "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  base: "/docs/",
  experimental: {
    renderBuiltUrl: (file, { type }) =>
      type === "asset" && file.endsWith(".css") ? "https://cdn.test/" + file : undefined,
  },
  plugins: [vuesho()],
});
`,
      },
      cleanup,
      { linkedContent: true, linkedRoot: true },
    );
    // Plain Vite keeps the path of the root through the symlink, while the `vuesho` command resolves the real path.
    const vite = path.join(root, "node_modules/vite/bin/vite.js");
    const result = spawnSync(process.execPath, [vite, "build", root], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    out = path.join(root, ".output/public");
    return undo;
  }, 120_000);

  const cssOf = (page: string) => {
    const html = readFileSync(path.join(out, page, "index.html"), "utf8");
    return linksOf(html, "stylesheet")
      .map((href) => {
        expect(href).toMatch(/^https:\/\/cdn\.test\/assets\//);
        return readFileSync(path.join(out, href.slice("https://cdn.test/".length)), "utf8");
      })
      .join("\n");
  };

  test("a page links the style of its Markdown, and another page doesn't", () => {
    expect(cssOf("")).toContain(".page-style");
    expect(cssOf("other")).not.toContain(".page-style");
  });

  test("a lazy layout, a lazy slot of a plugin and the image zoom have their styles on the first paint", () => {
    expect(cssOf("post")).toContain(".post-style");
    expect(cssOf("other")).not.toContain(".post-style");
    expect(cssOf("other")).toContain(".slot-style");
    expect(cssOf("zoom")).toContain("[data-rmiz]");
    expect(cssOf("other")).toContain("--color-fd-background");
  });

  test("a page preloads the modules of what rendered it, and starts the app", () => {
    const html = readFileSync(path.join(out, "post/index.html"), "utf8");
    const modules = linksOf(html, "modulepreload");
    const entry = /<script type="module" src="([^"]+)"/.exec(html)![1]!;
    expect(modules).toContain(entry);
    const code = modules.map((href) => readFileSync(path.join(out, href.slice(6)), "utf8"));
    expect(code.some((text) => /class:\s*["'`]post["'`]/.test(text))).toBe(true);
    expect(new Set(modules).size).toBe(modules.length);
    const page = /"module":"([^"]+)"/.exec(html)![1]!;
    expect(page).toMatch(/^\/docs\/_vuesho\/m\/post-[\w-]+\.js$/);
    expect(modules).toContain(page);
  });

  test("a page links a file at the URL `experimental.renderBuiltUrl` gives, and the others at the base path", () => {
    const html = readFileSync(path.join(out, "post/index.html"), "utf8");
    const stylesheets = linksOf(html, "stylesheet");
    expect(stylesheets.length).toBeGreaterThan(0);
    for (const href of stylesheets)
      expect(href).toMatch(/^https:\/\/cdn\.test\/assets\/[\w-]+\.css$/);
    for (const href of linksOf(html, "modulepreload"))
      expect(href).toMatch(/^\/docs\/(assets|_vuesho\/m)\/[\w.-]+\.js$/);
    // The browser loads the stylesheet of a lazy layout from the CDN too, when it renders another page.
    const post = /^https:\/\/cdn\.test\/assets\/Post-[\w-]+\.css$/;
    expect(stylesheets).toContainEqual(expect.stringMatching(post));
    const layout = stylesheets.find((href) => post.test(href));
    const code = listFiles(path.join(out, "assets"))
      .filter((file) => file.endsWith(".js"))
      .map((file) => readFileSync(file, "utf8"));
    expect(code.some((text) => text.includes(JSON.stringify(layout)))).toBe(true);
  });
});

test("a build fails when `experimental.renderBuiltUrl` gives a relative URL for a file a page links", async () => {
  const root = await writeProject({ "content/index.md": "---\ntitle: Home\n---\n\nHome.\n" });
  const builder = await createBuilder({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [vuesho()],
    build: { write: false },
    experimental: { renderBuiltUrl: () => ({ relative: true }) },
  });
  // Rolldown collects the errors of the build in `errors`.
  await expect(builder.build(builder.environments.client!)).rejects.toMatchObject({
    errors: [
      {
        message: expect.stringMatching(
          /^\[Vuesho\] `experimental\.renderBuiltUrl` of the Vite config gave \{"relative":true\} for (assets|_vuesho\/m)\/[\w.-]+\.(js|css), which a page links from its HTML: return a URL as a string, or nothing for `base` and the file name\.$/,
        ),
      },
    ],
  });
}, 60_000);

describe("a built site in the browser", () => {
  let root: string;
  beforeAll(async () => {
    root = await createProject({
      "src/components/content/Badge.vue": `<script setup>
defineProps(["text"]);
</script>

<template><span class="badge">{{ text }}</span></template>

<style>
.badge { color: rgb(0, 0, 9) }
</style>
`,
      "content/index.md": "---\ntitle: Home\n---\n\n[Styled](/styled)\n",
      "content/styled.md": `---
title: Styled
---

<p class="own">Own</p>

<Badge text="New" />

<style>
.own { color: rgb(0, 0, 7) }
</style>
`,
    });
    build(root);
    return () => rm(root, { recursive: true, force: true });
  }, 120_000);

  /** The text of the stylesheets and modules that the HTML of a page links. */
  const linkedCode = (page: string) => {
    const out = path.join(root, ".output/public");
    const html = readFileSync(path.join(out, page, "index.html"), "utf8");
    return [...linksOf(html, "stylesheet"), ...linksOf(html, "modulepreload")]
      .map((href) => readFileSync(path.join(out, href), "utf8"))
      .join("\n");
  };

  test("a page loads only the components of the pages that it renders", () => {
    expect(linkedCode("styled").includes(".badge")).toBe(true);
    expect(linkedCode("").includes("badge")).toBe(false);
  });

  test(
    "a navigation shows the page with its styles and those of its components, which pointing at its link only preloads",
    { timeout: 60_000 },
    async () => {
      const url = await listen([path.join(root, ".output/server/index.mjs")]);
      const browser = await launchBrowser();
      try {
        const page = await browser.open();
        await page.goto(new URL("/", url).href);
        await page.waitFor(`!!document.getElementById("app").__vue_app__`, "the app to mount");
        await page.evaluate("window.__document = true");
        const stylesheets = `[...document.querySelectorAll('link[rel="stylesheet"]')].length`;
        const before = await page.evaluate<number>(stylesheets);
        await page.evaluate(
          `document.querySelector('a[href="/styled"]').dispatchEvent(new MouseEvent("mouseenter"))`,
        );
        await page.waitFor(
          `document.querySelectorAll('link[rel="preload"][as="style"]').length > 0`,
          "the stylesheets of the page to preload",
        );
        expect(await page.evaluate(stylesheets)).toBe(before);
        // The router shows the page once its stylesheets apply, so they apply in its `afterEach`.
        const colors = await page.evaluate<string[]>(`new Promise((resolve) => {
          const router = document.getElementById("app").__vue_app__._context.provides[Symbol.for("vuesho:router")];
          const remove = router.afterEach(() => {
            remove();
            resolve([".own", ".badge"].map((selector) => getComputedStyle(document.querySelector(selector)).color));
          });
          document.querySelector('a[href="/styled"]').click();
        })`);
        expect(colors).toEqual(["rgb(0, 0, 7)", "rgb(0, 0, 9)"]);
        // The not found page is on screen in `afterEach` too.
        const notFound = await page.evaluate<string>(`new Promise((resolve) => {
          const router = document.getElementById("app").__vue_app__._context.provides[Symbol.for("vuesho:router")];
          router.afterEach(() => resolve(document.getElementById("app").textContent));
          router.push("/gone");
        })`);
        expect(notFound).toContain("404");
        expect(await page.evaluate("window.__document === true")).toBe(true);
        // The server answers the request of the missing page's data, which the console reports, with a 404.
        expect(page.problems.filter((problem) => !problem.includes("404"))).toEqual([]);
      } finally {
        await browser.close();
      }
    },
  );
});

describe("development", () => {
  let root: string;
  let server: ViteDevServer;
  // A custom page with a style block of each kind: plain CSS, a CSS module and another language, and a stylesheet.
  const styles = `<script setup>
import "./_plain.css";
</script>

<template>
  <p id="plain" class="plain">Plain</p>
  <p id="module" :class="$style.module">Module</p>
  <p id="post" class="post">PostCSS</p>
  <p id="block" class="block">Block</p>
</template>

<style>
.block { color: rgb(0, 0, 4) }
</style>

<style module>
.module { color: rgb(0, 0, 2) }
</style>

<style lang="postcss">
.post { color: rgb(0, 0, 3) }
</style>
`;
  beforeAll(async () => {
    const { cleanup, undo } = groupCleanup();
    root = await project(
      {
        ...site,
        "src/shared.ts": "export const shared = 1;\n",
        "src/pages/styles.vue": styles,
        "src/pages/_plain.css": ".plain { color: rgb(0, 0, 1) }\n",
        // A file that no module imports, whose classes the site's stylesheet has.
        "src/tone.ts": 'export const tone = "text-[#112233]";\n',
      },
      cleanup,
    );
    const note: PluginOption = {
      name: "note",
      resolveId: (id) => (id === "virtual:note.md" ? "\0virtual:note.md" : undefined),
      load: (id) => (id === "\0virtual:note.md" ? 'export default "note";\n' : undefined),
    };
    server = await startDev(root, undefined, { plugins: [note], cleanup, listen: true });
    await warmUp(server);
    return undo;
  }, 60_000);

  /** The stylesheets a page inlines, by the ids of their modules, with their text. */
  const stylesOf = async (page: string) => {
    const response = await fetch(new URL(page, server.resolvedUrls!.local[0]));
    expect(response.status).toBe(200);
    const html = await response.text();
    return [...html.matchAll(/<style data-vite-dev-id="([^"]+)">([^]*?)<\/style>/g)].map(
      ([, id, css]) => ({
        id: id!.replaceAll("&amp;", "&"),
        css: css!,
      }),
    );
  };
  const ids = async (page: string) =>
    (await stylesOf(page)).map(({ id }) => path.relative(root, id));

  test("a page inlines the stylesheets of what it rendered, the site's first, with their ids", async () => {
    const other = await ids("/other");
    expect(other[0]).toMatch(/style\/neutral\.css$/);
    expect(other.some((id) => id.startsWith("src/slot/Slot.vue?vue&type=style"))).toBe(true);
    expect(other.some((id) => id.includes("Post.vue"))).toBe(false);
    expect(await ids("/post")).toContainEqual(
      expect.stringMatching(/^src\/Post\.vue\?vue&type=style/),
    );
    // The text is the CSS of the module, as the dev server serves it, not the source of the page.
    const home = (await stylesOf("/")).find(({ id }) =>
      id.includes("content/index.md?vuesho-style"),
    )!;
    expect(home.css).toContain(".page-style");
    expect(home.css).not.toContain("title: Home");
  });

  test("the site's stylesheet is inlined as the browser's environment compiles it, which the server's doesn't", async () => {
    const [site] = await stylesOf("/");
    expect(site!.css).toContain("#112233");
    expect([...(server.environments.ssr.moduleGraph.getModulesByFile(site!.id) ?? [])]).toEqual([]);
  });

  test("an edit of a file whose classes only the site's stylesheet has is in the next render of a page", async () => {
    const file = path.join(root, "src/tone.ts");
    writeFileSync(file, readFileSync(file, "utf8").replace("#112233", "#445566"));
    const css = async () => (await stylesOf("/"))[0]!.css;
    await expect.poll(css, { timeout: 10_000 }).toContain("#445566");
  });

  test("each inlined style has the id that the module of the style gives Vite's client", async () => {
    for (const { id } of (await stylesOf("/styles")).filter(
      ({ id }) => id.includes("styles.vue") || id.endsWith(".css"),
    )) {
      const module = await server.environments.client.transformRequest(
        `/${path.relative(root, id)}`,
      );
      expect(module?.code).toContain(`const __vite__id = ${JSON.stringify(id)}`);
    }
  });

  test(
    "an edit of a stylesheet, a style block, a module style and a style of another language updates the page in the browser",
    { timeout: 60_000 },
    async () => {
      const browser = await launchBrowser();
      try {
        const page = await browser.open();
        await page.goto(new URL("/styles", server.resolvedUrls!.local[0]).href);
        await page.waitFor(`!!document.getElementById("app").__vue_app__`, "the app to mount");
        await page.evaluate("window.__document = true");
        const color = (id: string) =>
          `getComputedStyle(document.getElementById(${JSON.stringify(id)})).color`;
        const edits: [id: string, file: string, from: string, to: string][] = [
          ["plain", "src/pages/_plain.css", "rgb(0, 0, 1)", "rgb(0, 1, 1)"],
          ["block", "src/pages/styles.vue", "rgb(0, 0, 4)", "rgb(0, 1, 4)"],
          ["module", "src/pages/styles.vue", "rgb(0, 0, 2)", "rgb(0, 1, 2)"],
          ["post", "src/pages/styles.vue", "rgb(0, 0, 3)", "rgb(0, 1, 3)"],
        ];
        for (const [id, file, from, to] of edits) {
          expect(await page.evaluate(color(id))).toBe(from);
          const at = path.join(root, file);
          writeFileSync(at, readFileSync(at, "utf8").replace(from, to));
          await page.waitFor(
            `${color(id)} === ${JSON.stringify(to)}`,
            `the style of #${id} to update`,
          );
        }
        expect(await page.evaluate("window.__document === true")).toBe(true);
        expect(page.problems).toEqual([]);
      } finally {
        await browser.close();
      }
    },
  );

  test("a virtual module whose id ends like a Markdown file is another plugin's", async () => {
    const result = await server.environments.ssr.transformRequest("virtual:note.md");
    expect(result?.code).toContain('"note"');
    expect(result?.code).not.toContain("ssrRender");
  });

  test("the module of a page is its file in the dev server", async () => {
    const response = await fetch(new URL("/post", server.resolvedUrls!.local[0]));
    expect(await response.text()).toContain('"module":"/content/post.md?collection=content"');
  });

  test("an edit of a page's style is in the next render of the page", async () => {
    const page = path.join(root, "content/index.md");
    writeFileSync(page, readFileSync(page, "utf8").replace("color: red", "color: blue"));
    const css = async () => (await stylesOf("/")).map(({ css }) => css).join("\n");
    await expect.poll(css, { timeout: 10_000 }).toContain("color: blue");
  });

  test("an unscoped style of a page is inlined by its page only", async () => {
    const style = expect.stringMatching(/^content\/index\.md\?vuesho-style/);
    expect(await ids("/")).toContainEqual(style);
    expect(await ids("/other")).not.toContainEqual(style);
  });

  test("a stylesheet added while the server runs is inlined on the next request", async () => {
    expect(await ids("/post")).not.toContain("src/extra.css");
    writeFileSync(path.join(root, "src/extra.css"), ".extra { color: green }\n");
    const post = path.join(root, "src/Post.vue");
    writeFileSync(
      post,
      readFileSync(post, "utf8").replace(
        "defineProps",
        'import "./extra.css";\nimport { shared } from "./shared";\nvoid shared;\ndefineProps',
      ),
    );
    await expect.poll(() => ids("/post"), { timeout: 10_000 }).toContain("src/extra.css");
    writeFileSync(path.join(root, "src/shared.css"), ".shared { color: green }\n");
    writeFileSync(
      path.join(root, "src/shared.ts"),
      'import "./shared.css";\nexport const shared = 1;\n',
    );
    await expect.poll(() => ids("/post"), { timeout: 10_000 }).toContain("src/shared.css");
  });
});

describe("a collection whose folder is a symlink, in development", () => {
  let root: string;
  let server: ViteDevServer;
  beforeAll(async () => {
    const { cleanup, undo } = groupCleanup();
    root = await project(site, cleanup, { linkedContent: true });
    server = await startDev(root, undefined, { cleanup, listen: true });
    await warmUp(server);
    return undo;
  }, 60_000);

  const content = async () => {
    const url = new URL(toPageDataPath("/other"), server.resolvedUrls!.local[0]);
    return (await (await fetch(url)).json()) as {
      body: { module: string; file: string };
      toc: unknown;
    };
  };

  test("the update of a page names the file its body has, and an edit shows", async () => {
    const { body } = await content();
    // The content folder is a symlink, and the body names the real path of the file, with the query of its collection.
    expect(body.file).toBe("content-files/other.md?collection=content");
    const module = await server.environments.client.transformRequest(body.module);
    expect(module?.code).toContain(`(${JSON.stringify(body.file)}, mod)`);
    writeFileSync(path.join(root, "content/other.md"), "---\ntitle: Other\n---\n\n## Edited\n");
    await expect
      .poll(async () => JSON.stringify((await content()).toc), { timeout: 10_000 })
      .toContain("Edited");
  });
});
