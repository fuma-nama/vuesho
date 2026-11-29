// The site of `hydration.test.ts`, whose content pages use one of the layouts of the UI. The same module runs on the
// server (`hydration/server-entry.ts`) and in the browser (`hydration.test.ts`), so both render the same data. A layout
// of another package tests with its exports, the data and the parts of its cases.
import { defineComponent, Fragment, h, shallowRef, type Component, type VNode } from "vue";
import type { ContentPage, Theme } from "vuesho/client";
import type { PageContent, PageTree } from "../../src/site/types";
import type { PluginThemeEntry } from "../../src/app/theme";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import { serializeLayoutProps, serializePageTree } from "../../src/pages/serialize";
import { baseTheme } from "../../src/theme";
import defaultTheme from "../../src/theme/default";
import GlassLayout from "../../src/theme/layouts/Glass";
import NotebookLayout from "../../src/theme/layouts/Notebook";
import SpaciousLayout from "../../src/theme/layouts/Spacious";
import { Languages } from "../../src/ui/icons";
import HomeLayout from "../../src/theme/layouts/Home.vue";
import DocsLayoutView from "../../src/theme/layouts/Docs";
import minisearchTheme from "../../src/theme/search/minisearch";
import feedbackTheme from "../fixtures/feedback/theme.js";
import type { TestPage, TestSite } from "@vuesho/testing/app";

declare module "../../src/site/types" {
  interface PageData {
    feedback?: { action: string };
  }
}

/** A nested page, so that the sidebar opens folders and the breadcrumb has items. */
export const PAGE_URL = "/docs/configure/theme";

const server = {
  site: { name: "Vuesho", description: "Docs of Vuesho" },
  dir: "ltr",
  colorMode: {
    default: "system",
    fixed: false,
    hotKey: "d",
    storageKey: "vuesho-color-mode",
    attribute: "class",
  },
  notFound: "/404",
  rootProps: {},
  layoutProps: {
    nav: { title: "Vuesho", url: "/" },
    links: [
      { text: "Blog", url: "/blog" },
      { text: "Fumadocs", url: "https://fumadocs.dev", external: true },
    ],
    githubUrl: "https://github.com/fuma-nama/vuesho",
  },
  // Every node has an `$id`, as in the trees of the loader, because tabs are matched by it.
  tree: {
    $id: "root",
    name: "Docs",
    children: [
      {
        $id: "guide",
        type: "folder",
        name: "Guide",
        description: "Learn Vuesho",
        root: true,
        icon: Languages,
        index: { $id: "guide/index.mdx", type: "page", name: "Introduction", url: "/docs" },
        children: [
          { $id: "guide/separator", type: "separator", name: "Getting started" },
          {
            $id: "guide/install.mdx",
            type: "page",
            name: h(Fragment, ["Install", h("span", { "data-status": "new" }, "new")]),
            url: "/docs/install",
            icon: "📦",
            status: "new",
          } as PageTree.Item,
          {
            $id: "guide/configure",
            type: "folder",
            name: "Configure",
            index: {
              $id: "guide/configure/index.mdx",
              type: "page",
              name: "Configure",
              url: "/docs/configure",
            },
            children: [
              {
                $id: "guide/configure/theme.mdx",
                type: "page",
                name: "Theme",
                url: "/docs/configure/theme",
              },
            ],
          },
          {
            $id: "guide/source",
            type: "page",
            name: "Source code",
            url: "https://github.com/fuma-nama/vuesho",
            external: true,
          },
        ],
      },
      {
        $id: "api",
        type: "folder",
        name: "API",
        root: true,
        children: [{ $id: "api/index.mdx", type: "page", name: "Reference", url: "/api" }],
      },
    ],
  },
} satisfies Omit<SiteData, "tree"> & { tree: PageTree.Root };

let serialized: Promise<SiteData> | undefined;
export function siteData(): Promise<SiteData> {
  serialized ??= (async () => ({
    ...server,
    layoutProps: await serializeLayoutProps(server.layoutProps),
    tree: await serializePageTree(server.tree),
  }))();
  return serialized;
}

export const page: PageContent = {
  url: PAGE_URL,
  kind: "content",
  params: {},
  data: { title: "Theme", description: "Change the colors of the site." },
  pageData: {
    title: "Theme",
    description: "Change the colors of the site.",
    githubUrl: "https://github.com/fuma-nama/vuesho/blob/dev/content/theme.mdx",
    markdownUrl: "/theme.md",
    feedback: { action: "/api/feedback" },
    lastModified: "2026-01-02T00:00:00.000Z",
  },
  toc: [
    { title: "Colors", url: "#colors", depth: 2 },
    { title: "Dark mode", url: "#dark-mode", depth: 3 },
    {
      title: ["The ", { type: "code", children: ["accent"] }, " color"],
      url: "#accent",
      depth: 3,
      _step: 7,
    },
  ],
  body: {
    html: '<h2 id="colors">Colors</h2><p>Pick a color.</p><h3 id="dark-mode">Dark mode</h3><p>It follows the system.</p><h3 id="accent">The <code>accent</code> color</h3>',
  },
  head: [{ tag: "title", content: "Theme" }],
};

export const VIEW_URL = "/blog";

const view: PageContent = {
  url: VIEW_URL,
  kind: "view",
  type: "blog.index",
  params: {},
  props: { posts: ["Hello"] },
  pageData: { title: "Blog" },
  head: [{ tag: "title", content: "Blog" }],
};

const Home = defineComponent({
  props: { page: Object },
  setup() {
    return () => h(HomeLayout, null, () => h("h1", "Vuesho"));
  },
});

const ThemeNotebook = defineComponent({
  props: { page: { type: Object as () => ContentPage, required: true } },
  setup(props) {
    return () =>
      h(NotebookLayout, {
        page: props.page,
        layoutProps: { tabMode: "navbar", nav: { title: "From the theme" } },
      });
  },
});

export const marker = (text: string) =>
  defineComponent(() => () => h("p", { "data-slot": text }, text));

export const part = (text: string) =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { attrs }) {
      return () => h("span", { "data-part": text, class: attrs.class }, text);
    },
  });

/** A container that renders the content it receives as `children`. */
export const frame = (text: string) =>
  defineComponent({
    inheritAttrs: false,
    props: { children: { type: Object as () => VNode, required: true } },
    setup(props, { attrs }) {
      return () => h("div", { "data-part": text, class: attrs.class }, [h(props.children)]);
    },
  });

/** A table of contents that renders the header it receives. */
const toc = defineComponent({
  inheritAttrs: false,
  props: { header: { type: Object as () => VNode, default: undefined } },
  setup(props) {
    return () =>
      h("div", { "data-part": "Contents of the theme" }, [
        "Contents of the theme",
        props.header && h(props.header),
      ]);
  },
});

export const panel = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs }) {
    return () =>
      h("div", { "data-part": "Panel of the theme" }, [
        h(attrs.head as Component),
        h(attrs.tabDropdown as Component),
      ]);
  },
});

const WithTemplates = defineComponent({
  props: { page: { type: Object as () => ContentPage, required: true } },
  setup(props) {
    return () =>
      h(
        DocsLayoutView,
        { page: props.page },
        {
          "page-actions": () => h("p", "Action of the layout"),
          "sidebar-banner": () => h("p", "Banner of the layout"),
          "nav-title": (props: { class?: string }) =>
            h(
              "a",
              { href: "/home", class: props.class, "data-part": "layout" },
              "Title of the layout",
            ),
          breadcrumb: () => h("nav", { "data-part": "breadcrumb" }, "Path of the layout"),
        },
      );
  },
});

export const filled = shallowRef(false);

const FilledLater = defineComponent({
  props: { page: { type: Object as () => ContentPage, required: true } },
  setup(props) {
    return () =>
      h(
        DocsLayoutView,
        {
          page: props.page,
          pageProps: filled.value ? { tableOfContent: { header: "Header of the options" } } : {},
        },
        filled.value ? { "page-actions": () => h("p", "Action that came later") } : {},
      );
  },
});

export const views = { "blog.index": Home };

export const chatOpen = shallowRef(true);

export const earlierChat: Theme = {
  layoutProps: () => ({
    links: [{ text: "Link of the app", url: "/app" }],
    aiChat: {
      open: false,
      onOpenChange: () => {},
      panel: marker("Panel of an earlier theme"),
      trigger: false,
    },
  }),
};

export const chatProps: Theme["layoutProps"] = () => () => ({
  aiChat: {
    open: chatOpen.value,
    onOpenChange: (open: boolean) => void (chatOpen.value = open),
    panel: marker("Panel of the chat"),
    trigger: true,
  },
});

export const cases = {
  docs: { extends: defaultTheme, views },
  notebook: { extends: baseTheme, views, layouts: { default: NotebookLayout } },
  glass: { extends: baseTheme, views, layouts: { default: GlassLayout } },
  spacious: { extends: baseTheme, views, layouts: { default: SpaciousLayout } },
  theme: { extends: baseTheme, layouts: { default: ThemeNotebook } },
  home: { extends: baseTheme, layouts: { default: Home } },
  homePage: { extends: baseTheme, layouts: { default: HomeLayout } },
  slots: {
    extends: defaultTheme,
    views,
    slots: {
      "layout-top": marker("Top of the site"),
      "sidebar-banner": marker("Banner of the theme"),
      "toc-header": marker("Above the table of contents"),
      "page-actions": [marker("First action"), marker("Second action")],
    },
  },
  templates: {
    extends: defaultTheme,
    views,
    layouts: { default: WithTemplates },
    slots: {
      "page-actions": marker("Action of the theme"),
      "nav-title": part("Title of the theme"),
    },
  },
  later: {
    extends: defaultTheme,
    views,
    layouts: { default: FilledLater },
    slots: { "page-container": frame("Page of the theme") },
  },
  parts: {
    extends: [defaultTheme, { slots: { "nav-title": part("First title") } }],
    views,
    slots: {
      "nav-title": part("Title of the theme"),
      "color-mode-switch": part("Switch of the theme"),
      "sidebar-trigger": part("Trigger of the theme"),
      footer: part("Footer of the theme"),
      toc,
      "toc-header": marker("Header of the contents"),
      "page-container": frame("Page of the theme"),
    },
  },
  chat: { extends: [defaultTheme, earlierChat], views, layoutProps: chatProps },
  homeChat: {
    extends: [baseTheme, earlierChat],
    layouts: { default: HomeLayout },
    layoutProps: chatProps,
  },
} satisfies Record<string, Theme>;

export type CaseName = keyof typeof cases;

/** The search of every case, whose dialog the layouts open. */
export const searchPlugin: PluginThemeEntry = {
  plugin: "minisearch",
  module: "vuesho/theme/search/minisearch",
  theme: minisearchTheme,
};

function pluginsOf(name: CaseName): PluginThemeEntry[] {
  const search = searchPlugin;
  if (name !== "slots") return [search];
  return [
    { plugin: "feedback", module: "vuesho-feedback-fixture/theme", theme: feedbackTheme },
    search,
  ];
}

/** The site of a case. */
export const siteOf = (name: CaseName): TestSite => ({
  theme: cases[name],
  plugins: pluginsOf(name),
});

/** The page at `url`, with the data routes of the site. */
export async function pageAt(
  url: string,
  layoutProps: Partial<SiteData["layoutProps"]> = {},
): Promise<TestPage> {
  const data = await siteData();
  return {
    url,
    data: {
      [toSiteDataPath("en")]: { ...data, layoutProps: { ...data.layoutProps, ...layoutProps } },
      [toPageDataPath(PAGE_URL)]: page,
      [toPageDataPath(VIEW_URL)]: view,
    },
  };
}

/** The pages the server renders: the content page in each case, and the view in a docs layout with tabs. */
export const pages: Record<string, { site: TestSite; page: () => Promise<TestPage> }> = {
  ...Object.fromEntries(
    (Object.keys(cases) as CaseName[]).map((name) => [
      name,
      { site: siteOf(name), page: () => pageAt(PAGE_URL) },
    ]),
  ),
  // The layout props have tabs, which only the docs layouts take.
  view: {
    site: siteOf("spacious"),
    page: () => pageAt(VIEW_URL, { tabs: [{ title: "Tab of the config", url: "/docs" }] }),
  },
};
