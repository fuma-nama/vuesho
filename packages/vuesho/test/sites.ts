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

export const theme = {
  head: [{ tag: "script", content: "theme()" }] satisfies HeadTag[],
  bodies: {},
};
export const customPages = [
  { file: "src/pages/about.vue", path: "/about", options: () => undefined },
];

export const serveWithTheme = (app: Site) =>
  serve(app, {
    assets: createClientBuild({ entry: "/assets/entry.js", css: [{ href: "/assets/style.css" }] }),
    theme,
    pages: customPages,
  });

export async function contextOf(app: Site, options: ServeOptions = {}) {
  await serve(app, options)(`${(options.base ?? "/").slice(0, -1)}${toPageDataPath("/")}`);
  return getSiteContext();
}

export function payloadOf(html: string): DocumentPayload {
  return JSON.parse(
    /<script type="application\/json" id="__VUESHO__"[^>]*>(.*?)<\/script>/.exec(html)![1]!,
  );
}

export async function indexedDocuments(response: Response): Promise<SearchDocument[]> {
  const { index } = (await response.json()) as MiniSearchIndex;
  return Object.entries(index.storedFields).map(
    ([short, fields]) => ({ ...fields, id: index.documentIds[short] }) as SearchDocument,
  );
}

export const indexedPages = async (response: Response) =>
  (await indexedDocuments(response)).filter((doc) => doc.type === "page").map((doc) => doc.url);

export const notes: Record<string, { title: string; html: string }> = {
  "index.md": { title: "Notes", html: "<p>Welcome</p>" },
  "first.md": { title: "First", html: "<p>The <b>first</b> note</p>" },
};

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

export const i18nSite = (hideLocale: HideLocale, fallbackLanguage?: null) =>
  serveWithTheme(i18nApp(hideLocale, fallbackLanguage));
