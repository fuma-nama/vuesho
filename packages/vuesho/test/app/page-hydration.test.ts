// @vitest-environment jsdom
import { mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, onTestFinished, test, vi } from "vitest";
import { createSSRApp, defineComponent, h, nextTick, ref, renderSlot, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import type { ContentPage } from "vuesho/client";
import { createAppState } from "../../src/app/app";
import { appStateKey } from "../../src/app/composables";
import { createColorMode } from "../../src/app/color-mode";
import { createLoad } from "../../src/app/data-routes";
import { resolveColorMode, type ColorModePreference } from "../../src/site/color-mode";
import { loadPage } from "../../src/app/load-page";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import type { PageContent } from "../../src/site/types";
import type { PageModule } from "../../src/markdown/outputs-server";
import { toAppSite } from "@vuesho/testing/app";
import { compilePage, componentsModule, importPage } from "@vuesho/testing/pages";
import testTheme from "./theme";

let dir: string;
beforeAll(async () => {
  dir = await realpath(await mkdtemp(path.join(tmpdir(), "vuesho-hydration-")));
  await symlink(
    path.resolve(import.meta.dirname, "../../node_modules"),
    path.join(dir, "node_modules"),
  );
  await writeFile(path.join(dir, "none.ts"), "export {};\n");
});
afterAll(() => rm(dir, { recursive: true, force: true }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const source = `<div class="note">

Scoped **text** and {{ count }}.

</div>

\`\`\`js
const a = 1;
\`\`\`

<script setup>
const count = 2;
</script>

<style scoped>
p { color: red }
</style>
`;

const siteData: SiteData = {
  site: { name: "Vuesho" },
  dir: "ltr",
  layoutProps: {},
  rootProps: {},
  tree: { $fumadocs_loader: "page-tree", data: { name: "Docs", children: [] } },
  colorMode: {
    default: "system",
    fixed: false,
    hotKey: "d",
    storageKey: "vuesho-color-mode",
    attribute: "class",
  },
  notFound: "/404",
};

async function component(ssr: boolean, page = source, components?: string): Promise<Component> {
  return (await pageModule(ssr, page, components)).default as Component;
}

async function pageModule(
  ssr: boolean,
  page: string,
  components = path.join(dir, "none.ts"),
): Promise<PageModule> {
  const out = await compilePage({ source: page, dir, components });
  return (await importPage(out, out.file, { ssr })) as unknown as PageModule;
}

test("the server's HTML hydrates in the browser without a warning", async () => {
  const html = await renderToString(createSSRApp(await component(true)));
  const root = document.createElement("div");
  root.innerHTML = html;
  const note =
    '<div class="note" data-v-page=""><p data-v-page="">Scoped <strong data-v-page="">text</strong> and 2.</p></div>';
  expect(root.querySelector(".note")?.outerHTML).toBe(note);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  createSSRApp(await component(false)).mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.querySelector(".note")?.outerHTML).toBe(note);
});

test("a page whose content is all static, which the browser's compile makes one static node of several roots, hydrates without a warning in a slot", async () => {
  const page = `${Array.from({ length: 12 }, (_, i) => `- Item **${i}**`).join("\n")}\n\nA paragraph.\n\nAnother one.\n`;
  const Layout = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h("div", { class: "prose" }, [renderSlot(slots, "default")]),
  });
  const app = (Page: Component) => () => h(Layout, null, { default: () => [h(Page)] });
  const html = await renderToString(createSSRApp(app(await component(true, page))));
  const root = document.createElement("div");
  root.innerHTML = html;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  createSSRApp(app(await component(false, page))).mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.querySelectorAll(".prose li")).toHaveLength(12);
});

test("a capitalized tag is a component and a lowercase one an element in the server's HTML, which hydrates without a warning", async () => {
  const page = "<Card>One</Card>\n\n<card>Two</card>\n\n<x-widget>Three</x-widget>\n";
  const html = await renderToString(createSSRApp(await component(true, page, componentsModule)));
  const root = document.createElement("div");
  root.innerHTML = html;
  const cards = '<div data-c="Card">One</div><card>Two</card><x-widget>Three</x-widget>';
  expect(root.innerHTML.replace(/<!--[[\]]?-->/g, "")).toBe(cards);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  createSSRApp(await component(false, page, componentsModule)).mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.innerHTML.replace(/<!--[[\]]?-->/g, "")).toBe(cards);
});

test("a component in a title of the table of contents of a compiled page is the page's, which renders on the server and hydrates at once", async () => {
  const { toTocItems } = await import("vuesho/theme");
  const page = '## New <Badge color="green">beta</Badge>\n';
  const server = await pageModule(true, page, componentsModule);
  const toc = server.toc!;
  const titleOf = async (mod: PageModule) => {
    const content: PageContent = {
      kind: "content",
      params: {},
      url: "/guide",
      pageData: { title: "Guide" },
      data: {},
      toc: structuredClone(toc),
      body: { module: "/assets/guide.js", file: "content/guide.md", load: async () => mod },
    };
    const load = createLoad("/", {
      [toSiteDataPath("en")]: siteData,
      [toPageDataPath("/guide")]: content,
    });
    const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] }));
    const shown = (await loadPage(state, "/guide"))!;
    const [item] = toTocItems((shown.page as ContentPage).toc);
    return () =>
      createSSRApp({ render: () => h("a", { href: item!.url }, h(item!.title as Component)) });
  };
  const html = await renderToString((await titleOf(server))());
  const root = document.createElement("div");
  root.innerHTML = html;
  const title = '<a href="#new-beta">New <span data-c="Badge" color="green">beta</span></a>';
  expect(root.innerHTML.replace(/<!--[[\]]?-->/g, "")).toBe(title);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  (await titleOf(await pageModule(false, page, componentsModule)))().mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.innerHTML.replace(/<!--[[\]]?-->/g, "")).toBe(title);
});

test("a link to a file has the URL the server resolved for its content, wherever the content renders, with the base path", async () => {
  vi.stubEnv("BASE_URL", "/docs/");
  const page =
    '[Use](./guide/use.md#setup) and [npm](./guide/use.md?tab=npm) and <a href="../index.md">home</a> and [gone](./gone.md) and <a href="/about#team">about</a>\n';
  const contentOf = async (ssr: boolean) => {
    const mod = { default: await component(ssr, page) };
    const content: PageContent = {
      kind: "content",
      params: {},
      url: "/guide",
      pageData: { title: "Guide" },
      data: {},
      toc: [],
      body: { module: "/assets/guide.js", file: "content/guide.md", load: async () => mod },
      links: {
        "guide/use.md#setup": "/guide/use#setup",
        "guide/use.md?tab=npm": "/guide/use?tab=npm",
        "../index.md": "/",
      },
    };
    const load = createLoad("/", {
      [toSiteDataPath("en")]: siteData,
      [toPageDataPath("/guide")]: content,
    });
    const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] }));
    return { mod, shown: (await loadPage(state, "/guide"))! };
  };
  const index = (Content: Component) => ({ render: () => h("main", [h(Content)]) });
  const server = await contentOf(true);
  const html = await renderToString(
    createSSRApp(index((server.shown.page as ContentPage).Content)),
  );
  const root = document.createElement("div");
  root.innerHTML = html;
  expect(links(root)).toEqual([
    ["/docs/guide/use#setup", "Use"],
    ["/docs/guide/use?tab=npm", "npm"],
    ["/docs/", "home"],
    ["./gone.md", "gone"],
    ["/docs/about#team", "about"],
  ]);
  const bare = document.createElement("div");
  bare.innerHTML = await renderToString(createSSRApp(index(server.mod.default)));
  expect(links(bare)).toEqual([
    ["./guide/use.md#setup", "Use"],
    ["./guide/use.md?tab=npm", "npm"],
    ["../index.md", "home"],
    ["./gone.md", "gone"],
    ["/docs/about#team", "about"],
  ]);

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const client = await contentOf(false);
  createSSRApp(index((client.shown.page as ContentPage).Content)).mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(links(root)).toEqual([
    ["/docs/guide/use#setup", "Use"],
    ["/docs/guide/use?tab=npm", "npm"],
    ["/docs/", "home"],
    ["./gone.md", "gone"],
    ["/docs/about#team", "about"],
  ]);
});

const links = (root: Element) =>
  [...root.querySelectorAll("a")].map((link) => [link.getAttribute("href"), link.textContent]);

test("the content of other pages that a view shows renders on the server with its links, and the browser hydrates it without a warning", async () => {
  const stateOf = async (ssr: boolean) => {
    const mod = {
      default: await component(ssr, "Read [the guide](./guide.md).\n\nA **note**.\n"),
    };
    const view: PageContent = {
      kind: "view",
      type: "notes",
      url: "/notes",
      params: {},
      props: {},
      pageData: { title: "Notes" },
      contentOf: {
        a: {
          url: "/notes/a",
          params: {},
          body: { module: "/assets/note.js", file: "content/notes/a.md", load: async () => mod },
          links: { "guide.md": "/guide" },
        },
        b: { url: "/notes/b", params: {}, body: { html: "<p>An <em>HTML</em> body.</p>" } },
        c: { url: "/notes/c", params: {} },
      },
    };
    const load = createLoad("/", {
      [toSiteDataPath("en")]: siteData,
      [toPageDataPath("/notes")]: view,
    });
    const state = await createAppState("en", load, toAppSite({ theme: testTheme, routes: [] }));
    return { state, shown: (await loadPage(state, "/notes"))! };
  };
  const appOf = async (ssr: boolean) => {
    const { state, shown } = await stateOf(ssr);
    expect(shown.files).toEqual(["content/notes/a.md"]);
    return createSSRApp({ render: () => h(shown.component, { page: shown.page }) }).provide(
      appStateKey,
      state,
    );
  };

  const html = await renderToString(await appOf(true));
  const root = document.createElement("div");
  root.innerHTML = html;
  const rendered = root.innerHTML;
  expect(root.querySelector("main")?.textContent).toBe("Read the guide.A note.An HTML body.");
  expect(links(root)).toEqual([["/guide", "the guide"]]);

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  (await appOf(false)).mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  expect(root.innerHTML).toBe(rendered);
});

test("a native tag keeps the rules of Vue's compiler in the browser, like `v-model` on a `<select>`", async () => {
  const page =
    '<select v-model="pick"><option>a</option><option>b</option></select> {{ pick }}\n\n<script setup>\nimport { ref } from "vue";\nconst pick = ref("b");\n</script>\n';
  const root = document.createElement("div");
  root.innerHTML = await renderToString(createSSRApp(await component(true, page)));
  createSSRApp(await component(false, page)).mount(root);
  const select = root.querySelector("select")!;
  expect(select.value).toBe("b");
  select.value = "a";
  select.dispatchEvent(new Event("change"));
  await nextTick();
  expect(root.querySelector("p")!.textContent).toContain(" a");
});

test("a `<component>` keeps the rules of Vue in the browser, like `<KeepAlive>` and a `ref`, and renders nothing when its `is` is no component", async () => {
  const page = [
    "<script setup>",
    'import { defineComponent, h, onMounted, ref, shallowRef } from "vue";',
    "const mounts = [];",
    'const A = defineComponent({ setup: () => (onMounted(() => mounts.push("A")), () => h("b", "A")) });',
    'const B = defineComponent({ setup: () => (onMounted(() => mounts.push("B")), () => h("b", "B")) });',
    'const C = defineComponent({ setup: (_, { expose }) => (expose({ label: "C" }), () => h("b", "C")) });',
    "const view = shallowRef(A);",
    "const el = ref();",
    "const none = null;",
    "globalThis.vueshoComponentProbe = { mounts, view, B, A, el };",
    "</script>",
    "",
    '<KeepAlive :max="2"><component :is="view" /></KeepAlive> <component :is="C" ref="el" />',
    "",
    '<component :is="none">',
    "",
    "Hidden.",
    "",
    "</component>",
    "",
  ].join("\n");
  onTestFinished(
    () => void delete (globalThis as { vueshoComponentProbe?: unknown }).vueshoComponentProbe,
  );
  const root = document.createElement("div");
  root.innerHTML = await renderToString(createSSRApp(await component(true, page)));
  expect(root.innerHTML).not.toContain("Hidden");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  createSSRApp(await component(false, page)).mount(root);
  expect([...warn.mock.calls, ...error.mock.calls]).toEqual([]);
  const probe = (globalThis as { vueshoComponentProbe?: any }).vueshoComponentProbe;

  for (const view of [null, probe.B, probe.A]) {
    probe.view.value = view;
    await nextTick();
  }
  expect(probe.mounts).toEqual(["A", "B"]);
  expect(probe.el.value.label).toBe("C");
  expect(root.innerHTML).not.toContain("Hidden");
});

test("with `trailingSlash`, the app requests a data route and asks about a path at the URLs the document preloads and the server answers", async () => {
  vi.stubEnv("VUESHO_TRAILING_SLASH", "true");
  const requested: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    requested.push(`${method} ${url}`);
    return method === "HEAD" ? new Response(null, { status: 404 }) : Response.json({});
  });
  try {
    const load = createLoad("/docs/", {});
    await load("/api/news");
    await load(toPageDataPath("/guide"));
    expect(await load.canAnswer("/missing")).toBe(false);
    expect(requested).toEqual([
      "GET /docs/api/news/",
      "GET /docs/_vuesho/pages/guide.json",
      "HEAD /docs/missing/",
    ]);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

test("setting the color mode while it is fixed keeps the reader's choice, as next-themes does, which shows once it isn't", async () => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const ofPage = ref<ColorModePreference | undefined>("dark");
  const mode = createColorMode(resolveColorMode(), () => ofPage.value);
  const stop = mode.start();
  try {
    mode.preference.value = "light";
    expect(mode.preference.value).toBe("dark");
    expect(localStorage.getItem("vuesho-color-mode")).toBe("light");
    ofPage.value = undefined;
    await nextTick();
    expect(mode.preference.value).toBe("light");
    expect(document.documentElement.className).toBe("light");

    const fixed = createColorMode(resolveColorMode({ default: "dark", fixed: true }));
    fixed.preference.value = "light";
    expect(fixed.preference.value).toBe("dark");
  } finally {
    stop();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
