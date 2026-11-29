// The sites and the helpers that the tests of the server share: a collection of Markdown pages, a source of notes
// rendered by content hooks, and a site in two languages.
import { getSiteContext } from "../src/site/context";
import { toPageDataPath, type DocumentPayload } from "../src/pages/app-data";
import type { HeadTag } from "../src/site/head";
import { defineI18n } from "../src/i18n/index";
import type { Plugin } from "../src/site/plugin";
import { createSite, type Site } from "../src/site/site";
import type { SourceFile } from "../src/site/types";
import { recommendedPreset } from "../src/plugins/preset";
import type { SearchDocument } from "../src/search/engine";
import type { MiniSearchIndex } from "../src/search/minisearch/engine";
import { collectionOf } from "./collection";
import { createClientBuild, serve, type ServeOptions } from "@vuesho/testing/serve";

export const collection = collectionOf({
  "index.mdx": { title: "Home" },
  "guide/install.mdx": { title: "Install", description: "How to install" },
  "guide/meta.json": { title: "Guide" },
});

// The server and the prerenderer share one theme and one list of custom pages, since other ones would start the site
// again.
export const theme = {
  head: [{ tag: "script", content: "theme()" }] satisfies HeadTag[],
  bodies: {},
};
export const customPages = [
  { file: "src/pages/about.vue", path: "/about", options: () => undefined },
];

/** Serves a site with the theme and the custom page `/about`, and a browser build with a stylesheet. */
export const serveWithTheme = (app: Site) =>
  serve(app, {
    assets: createClientBuild({ entry: "/assets/entry.js", css: [{ href: "/assets/style.css" }] }),
    theme,
    pages: customPages,
  });

/** Serves a site and gives its context, as a plugin or a module of the server reads it with `getSiteContext()`. */
export async function contextOf(app: Site, options: ServeOptions = {}) {
  await serve(app, options)(`${(options.base ?? "/").slice(0, -1)}${toPageDataPath("/")}`);
  return getSiteContext();
}

/** What the app receives with the document of a page. */
export function payloadOf(html: string): DocumentPayload {
  return JSON.parse(
    /<script type="application\/json" id="__VUESHO__"[^>]*>(.*?)<\/script>/.exec(html)![1]!,
  );
}

/** The records of a search index of the default engine, the fields its saved index stores, with their ids. */
export async function indexedDocuments(response: Response): Promise<SearchDocument[]> {
  const { index } = (await response.json()) as MiniSearchIndex;
  return Object.entries(index.storedFields).map(
    ([short, fields]) => ({ ...fields, id: index.documentIds[short] }) as SearchDocument,
  );
}

/** The URLs of the pages of a search index. */
export const indexedPages = async (response: Response) =>
  (await indexedDocuments(response)).filter((doc) => doc.type === "page").map((doc) => doc.url);

export const notes: Record<string, { title: string; html: string }> = {
  "index.md": { title: "Notes", html: "<p>Welcome</p>" },
  "first.md": { title: "First", html: "<p>The <b>first</b> note</p>" },
};

/** Renders a page of notes from its HTML through the content hooks. */
export const notesPlugin: Plugin = {
  name: "notes",
  getPageBody: (current) =>
    "html" in current.data && typeof current.data.html === "string"
      ? { html: current.data.html }
      : undefined,
  getPageToc: () => [{ title: "Top", url: "#top", depth: 2 }],
  getPageText: (current) =>
    "html" in current.data && typeof current.data.html === "string"
      ? current.data.html.replace(/<[^>]+>/g, "")
      : undefined,
  getPageLastModified: () => new Date("2026-01-02T00:00:00Z"),
};

type NoteFile = SourceFile<{ pageData: { title: string; html: string }; metaData: {} }>;

/** A page of notes, which `notesPlugin` renders from its HTML. */
export const note = (path: string, title: string, html = `<p>${title}</p>`): NoteFile => ({
  type: "page",
  path,
  data: { title, html },
});

export const noteFiles = () =>
  Object.entries(notes).map(([path, data]) => note(path, data.title, data.html));

export const languages = collectionOf({
  "index.mdx": { title: "Home" },
  "index.cn.mdx": { title: "主页" },
  "guide/install.mdx": { title: "Install" },
  "guide/install.cn.mdx": { title: "安装" },
  "guide/english-only.mdx": { title: "English only" },
});

type HideLocale = "never" | "default-locale" | "always";

/** A site in English and Chinese, whose view `/blog` gives the language of its page. */
export function i18nApp(hideLocale: HideLocale, fallbackLanguage?: null) {
  const i18n = defineI18n({
    languages: ["en", "cn"],
    defaultLanguage: "en",
    hideLocale,
    fallbackLanguage,
  });
  return createSite(languages.toSource(), { i18n })
    .plugins(
      {
        name: "blog",
        routes({ createView }) {
          createView({
            path: "/blog",
            view: ({ lang }) => ({ type: "blog", props: { lang } }),
          });
        },
      },
      recommendedPreset(),
    )
    .config({
      site: {
        name: "Docs",
        baseUrl: "https://example.com",
        languages: { cn: { lang: "zh-CN", label: "中文", name: "文档" } },
      },
      ui: {
        translations: { cn: { "Search(search trigger)": "搜索" } },
      },
    });
}

/** Serves the site of `i18nApp()`. */
export const i18nSite = (hideLocale: HideLocale, fallbackLanguage?: null) =>
  serveWithTheme(i18nApp(hideLocale, fallbackLanguage));
