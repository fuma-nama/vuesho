// @vitest-environment jsdom
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { createApp, defineComponent, h, nextTick, reactive, ref, type Component } from "vue";
import type { PluginTheme } from "vuesho/client";
import { toDocuments } from "../../src/search/engine";
import type { SortedResult } from "../../src/search/result";
import { createIndex, type MiniSearchIndex } from "../../src/search/minisearch/engine";
import minisearchTheme from "../../src/theme/search/minisearch";
import type { IndexValues } from "../../src/search/plugin";
import type { SearchPluginDialogProps } from "../../src/theme/search/dialog";
import { createIndexSearch, useIndexSearch } from "../../src/theme/search/use-index-search";
import {
  SearchDialog,
  SearchDialogContent,
  SearchDialogInput,
  SearchDialogList,
} from "../../src/ui/components/dialog/search";
import type { SiteData } from "../../src/pages/app-data";
import Root from "../../src/theme/Root.vue";
import { useSearchContext } from "../../src/ui/contexts/search";
import { mount, stubBrowser } from "@vuesho/testing/dom";
import { createTestState, type TestStateOptions } from "@vuesho/testing/state";
import { readSearchResults, typeQuery } from "@vuesho/testing/search-dialog";

stubBrowser();

// The dialog and the module of its engine load lazily, and the first load transforms them, which is most of the time
// of these tests. Loading them once first keeps that out of the time of a test.
beforeAll(async () => {
  await Promise.all([
    import("../../src/theme/search/SearchDialog.vue"),
    import("vuesho/search/minisearch/client"),
  ]);
});

/** the index of the default engine, as `minisearchPlugin()` exports it */
const index: MiniSearchIndex = {
  lang: "en",
  index: createIndex(
    "en",
    toDocuments([
      {
        id: "/install",
        url: "/install",
        title: "Installation",
        breadcrumbs: ["Guide"],
        tag: "guide",
        structuredData: {
          headings: [{ id: "requirements", content: "Requirements" }],
          contents: [{ heading: "requirements", content: "Node.js 24 is required." }],
        },
      },
      {
        id: "/plugins",
        url: "/plugins",
        title: "Plugins",
        tag: "reference",
        structuredData: { headings: [], contents: [{ content: "Install a plugin." }] },
      },
    ]),
  ).toJSON(),
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  stubBrowser();
});

/**
 * Mounts the dialog of a theme with the props the root gives it, from the options of its plugin, in an app with the
 * themes of `app`.
 */
async function mountDialog(
  theme: PluginTheme,
  props: Record<string, unknown>,
  open = ref(true),
  app: Pick<TestStateOptions, "plugins" | "theme"> = {},
) {
  const dialog = [theme.slots!["search-dialog"]!].flat()[0] as Component;
  const { state, provide } = await createTestState(app);
  const mounted = createApp(
    defineComponent(() => () => h(dialog, { delayMs: 0, ...props, open: open.value })),
  );
  provide(mounted);
  mount(mounted);
  await vi.waitFor(() =>
    expect(document.querySelector("[data-fd-search-dialog-input]")).not.toBeNull(),
  );
  return state;
}

/** A `fetch` that answers the data route of an index, and `results` at any other URL. */
function stubFetch(results: SortedResult[] = []) {
  const fetch = vi.fn(async (input: string | URL) =>
    Response.json(/\/_vuesho\/search\/\w+\.json$/.test(String(input)) ? index : results),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

test("a static plugin: the dialog loads the index on the first search and searches it with the module of its engine", async () => {
  const fetch = stubFetch();
  await mountDialog(minisearchTheme, {
    type: "static",
  });
  await typeQuery("requirements");
  // The page with its breadcrumbs, then the heading.
  await vi.waitFor(() =>
    expect(readSearchResults()).toEqual(["GuideInstallation", "Requirements"]),
  );
  expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(["/_vuesho/search/en.json"]);
});

test("the dialog renders `search-footer` of the themes in its footer, of the plugins and the site", async () => {
  stubFetch();
  const plugin = { slots: { "search-footer": () => h("span", "Search powered by Acme") } };
  await mountDialog(minisearchTheme, { type: "static" }, ref(true), {
    plugins: [{ plugin: "acme", module: "acme/theme", theme: plugin }],
    theme: { slots: { "search-footer": () => h("a", { href: "/help" }, "Help") } },
  });
  const dialog = document
    .querySelector("[data-fd-search-dialog-input]")!
    .closest('[role="dialog"]')!;
  expect(dialog.textContent).toContain("Search powered by Acme");
  expect(dialog.querySelector('a[href="/help"]')?.textContent).toBe("Help");
});

test("the tags of the plugin filter the results", async () => {
  stubFetch();
  await mountDialog(minisearchTheme, {
    type: "static",
    tags: [
      { name: "Guide", value: "guide" },
      { name: "Reference", value: "reference" },
    ],
    defaultTag: "reference",
  });
  await typeQuery("install");
  // Only the page of the default tag, though both pages have "install".
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Plugins", "Install a plugin."]));
});

test("the tags are part of the dialog, so a closed dialog leaves none of them in the page", async () => {
  stubFetch();
  const open = ref(true);
  await mountDialog(
    minisearchTheme,
    { type: "static", tags: [{ name: "Guide", value: "guide" }] },
    open,
  );
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Guide");
  open.value = false;
  await vi.waitFor(() => expect(document.body.textContent).not.toContain("Guide"));
});

test("a dynamic plugin: the dialog fetches the results of the API", async () => {
  const results: SortedResult[] = [
    { id: "/x", url: "/x", type: "page", content: "From the server" },
  ];
  const fetch = stubFetch(results);
  await mountDialog(minisearchTheme, {
    type: "fetch",
    defaultTag: "guide",
  });
  await typeQuery("hello");
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["From the server"]));
  const url = new URL(String((fetch.mock.calls[0] as unknown[])[0]));
  expect(url.pathname).toBe("/_vuesho/search/en");
  expect(url.searchParams.get("query")).toBe("hello");
  expect(url.searchParams.get("tag")).toBe("guide");
});

for (const kind of ["fetch", "static"] as const) {
  test(`the dialog of a built-in engine requests its ${kind} index routes with the base path`, async () => {
    vi.stubEnv("BASE_URL", "/docs/");
    const fetch = stubFetch();
    try {
      await mountDialog(minisearchTheme, { type: kind });
      await typeQuery("hello");
      await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
      const url = new URL(String((fetch.mock.calls[0] as unknown[])[0]), "http://localhost");
      expect(url.pathname).toBe(
        kind === "fetch" ? "/docs/_vuesho/search/en" : "/docs/_vuesho/search/en.json",
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
}

test("a search engine of a package, from public entries: the dialog of the built-in engines searches its index with its module", async () => {
  const { default: acme } = await import("../fixtures/acme-search/theme");
  const fetch = vi.fn(async () =>
    Response.json([
      { url: "/install", title: "Installation", text: "Node.js 24 is required." },
      { url: "/plugins", title: "Plugins", text: "Add a plugin." },
    ]),
  );
  vi.stubGlobal("fetch", fetch);
  await mountDialog(acme, { type: "static" });
  await typeQuery("node");
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Installation"]));
  expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe("/_vuesho/search/en.json");
});

test("a dialog of the site searches the index of the plugin with its own tag", async () => {
  stubFetch();
  const Own = defineComponent({
    props: ["open", "links", "type", "delayMs"],
    setup(props) {
      const { search, onSearchChange, isLoading, data, error } = useIndexSearch(
        props as SearchPluginDialogProps & IndexValues,
        "reference",
        { client: () => import("vuesho/search/minisearch/client") },
      );
      return () =>
        h(
          SearchDialog,
          {
            search: search.value,
            isLoading: isLoading.value,
            data: data.value,
            error: error.value,
            open: props.open,
            "onUpdate:search": onSearchChange,
          },
          () => h(SearchDialogContent, () => [h(SearchDialogInput), h(SearchDialogList)]),
        );
    },
  });
  await mountDialog({ slots: { "search-dialog": Own } }, { type: "static" });
  await typeQuery("install");
  // Only the page of the tag, though both pages have "install".
  await vi.waitFor(() => expect(readSearchResults()).toEqual(["Plugins", "Install a plugin."]));
});

test("the search loads the index of the language of the page, when the reader goes to another one", async () => {
  const fetch = stubFetch();
  const props = reactive({ type: "static" as const, delayMs: 0 });
  let search!: ReturnType<typeof useIndexSearch>;
  const { state, provide } = await createTestState();
  const app = createApp(
    defineComponent(() => {
      search = useIndexSearch(props, undefined, {
        client: () => import("vuesho/search/minisearch/client"),
      });
      return () => null;
    }),
  );
  provide(app);
  mount(app);
  search.onSearchChange("install");
  await vi.waitFor(() => expect(search.data.value).toBeDefined());
  state.lang = "cn";
  await vi.waitFor(() =>
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "/_vuesho/search/en.json",
      "/_vuesho/search/cn.json",
    ]),
  );
});

test("the default dialog searches with the props of the language the reader goes to, and only when a prop it reads changed", async () => {
  const fetch = stubFetch();
  const props = reactive({ type: "static" });
  const open = ref(true);
  const state = await mountDialog(minisearchTheme, props, open);
  await typeQuery("requirements");
  await vi.waitFor(() =>
    expect(readSearchResults()).toEqual(["GuideInstallation", "Requirements"]),
  );
  // Closing and opening the dialog changes a prop the search doesn't read.
  open.value = false;
  await nextTick();
  open.value = true;
  await nextTick();
  state.lang = "cn";
  await vi.waitFor(() =>
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "/_vuesho/search/en.json",
      "/_vuesho/search/cn.json",
    ]),
  );
});

test("the search of a static index outside a dialog loads it with the module of its engine once per path, and again after a failure", async () => {
  vi.stubEnv("BASE_URL", "/docs/");
  try {
    let down = true;
    const fetch = vi.fn<(input: string | URL) => Promise<Response>>(async () =>
      down ? new Response(null, { status: 503 }) : Response.json(index),
    );
    vi.stubGlobal("fetch", fetch);
    let imports = 0;
    const searchOf = createIndexSearch({
      client: () => {
        imports++;
        return import("vuesho/search/minisearch/client");
      },
    });
    const values: IndexValues = { type: "static" };
    await expect(searchOf(values, "en")).rejects.toThrow(
      'The search index "/docs/_vuesho/search/en.json" failed to load: 503',
    );
    down = false;
    const search = await searchOf(values, "en");
    expect(await searchOf({ ...values }, "en")).toBe(search);
    expect((await search("requirements", {})).map((result) => result.content)).toEqual([
      "Installation",
      "Requirements",
    ]);
    await searchOf(values, "cn");
    // The routes of the language, with the base path.
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "/docs/_vuesho/search/en.json",
      "/docs/_vuesho/search/en.json",
      "/docs/_vuesho/search/cn.json",
    ]);
    expect(imports).toBe(3);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("the search of index routes that render on demand, outside a dialog, fetches the results of the search API with the options of the search", async () => {
  vi.stubEnv("BASE_URL", "/docs/");
  try {
    const results: SortedResult[] = [
      { id: "/x", url: "/x", type: "page", content: "From the server" },
    ];
    const fetch = stubFetch(results);
    const search = await createIndexSearch()({ type: "fetch" }, "en");
    expect(await search("hello", { tag: ["guide", "api"], limit: 5, mode: "vector" })).toEqual(
      results,
    );
    // The search API of the language, with the base path.
    const url = new URL(String((fetch.mock.calls[0] as unknown[])[0]));
    expect(url.pathname).toBe("/docs/_vuesho/search/en");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: "hello",
      tag: "guide,api",
      limit: "5",
      mode: "vector",
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

test("the hot key of the search plugin: a modifier in it is held while the other key is pressed, and the dialog has the props of its options", async () => {
  const site: SiteData = {
    site: { name: "Vuesho" },
    dir: "ltr",
    layoutProps: {},
    rootProps: {
      search: {
        hotKey: [
          { key: "Control", display: "Ctrl" },
          { key: "/", display: "/" },
        ],
        options: { type: "static" },
      },
    },
    tree: { $fumadocs_loader: "page-tree", data: { name: "Docs", children: [] } },
    colorMode: {
      default: "light",
      fixed: false,
      hotKey: false,
      storageKey: "vuesho-color-mode",
      attribute: "class",
    },
    notFound: "/404",
  };
  const Dialog = defineComponent({
    props: ["open", "type"],
    setup: (props) => () =>
      h("p", { id: "dialog" }, `${props.open ? "open" : "closed"} ${props.type}`),
  });
  const { provide } = await createTestState({
    theme: { slots: { "search-dialog": Dialog } },
    site,
  });
  const app = createApp({ render: () => h(Root) });
  provide(app);
  mount(app);
  const press = async (init: KeyboardEventInit) => {
    window.dispatchEvent(new KeyboardEvent("keydown", init));
    await nextTick();
    return document.querySelector("#dialog")?.textContent;
  };
  expect(await press({ key: "/" })).toBeUndefined();
  // The dialog receives the props of the plugin's options.
  expect(await press({ key: "/", ctrlKey: true })).toBe("open static");
});

test("a key of the hot key can be one of several, and its display a text per platform", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0)");
  const site: SiteData = {
    site: { name: "Vuesho" },
    dir: "ltr",
    layoutProps: {},
    rootProps: {
      search: {
        hotKey: [
          { key: ["Meta", "Control"], display: { mac: "⌘", other: "Ctrl" } },
          { key: "j", display: "J" },
        ],
      },
    },
    tree: { $fumadocs_loader: "page-tree", data: { name: "Docs", children: [] } },
    colorMode: {
      default: "light",
      fixed: false,
      hotKey: false,
      storageKey: "vuesho-color-mode",
      attribute: "class",
    },
    notFound: "/404",
  };
  const Dialog = defineComponent({
    props: ["open"],
    emits: ["update:open"],
    setup: (props) => () => h("p", { id: "dialog" }, props.open ? "open" : "closed"),
  });
  // The trigger of the layouts shows each key with its display.
  const Keys = defineComponent(() => {
    const { hotKey } = useSearchContext();
    return () =>
      h(
        "p",
        { id: "keys" },
        hotKey.value.map((key) => (typeof key.display === "string" ? key.display : h(key.display))),
      );
  });
  const { provide } = await createTestState({
    theme: { slots: { "search-dialog": Dialog } },
    site,
  });
  const app = createApp({ render: () => h(Root, null, () => h(Keys)) });
  provide(app);
  mount(app);
  await nextTick();
  expect(document.querySelector("#keys")?.textContent).toBe("CtrlJ");
  const press = async (init: KeyboardEventInit) => {
    window.dispatchEvent(new KeyboardEvent("keydown", init));
    await nextTick();
    return document.querySelector("#dialog")?.textContent;
  };
  expect(await press({ key: "j" })).toBeUndefined();
  expect(await press({ key: "j", ctrlKey: true })).toBe("open");
  expect(await press({ key: "j", metaKey: true })).toBe("closed");
});

test("an Escape that ends the composition of an IME doesn't close the dialog, and another one does", async () => {
  const open = ref(true);
  const app = createApp({
    render: () =>
      h(
        SearchDialog,
        {
          search: "",
          open: open.value,
          "onUpdate:open": (v: boolean) => {
            open.value = v;
          },
        },
        () => h(SearchDialogContent, () => h(SearchDialogInput)),
      ),
  });
  const { provide } = await createTestState();
  provide(app);
  mount(app);
  const input = await vi.waitFor(() => {
    const input = document.querySelector("[data-fd-search-dialog-input]");
    expect(input).not.toBeNull();
    return input!;
  });

  const escape = (init: KeyboardEventInit) =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...init }),
    );
  escape({ isComposing: true });
  escape({ keyCode: 229 });
  await nextTick();
  expect(open.value).toBe(true);

  escape({});
  await nextTick();
  expect(open.value).toBe(false);
});
