import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { createSSRApp, defineComponent, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { useSite } from "../../src/app/composables";
import { negotiateLanguage, getUiTranslations, type UIKey } from "../../src/i18n/i18n";
import { defineI18n, type I18nConfig } from "../../src/i18n/index";
import {
  FOOTNOTE_KEYS,
  FOOTNOTE_TEXTS,
  resolveLanguage,
  resolveLanguageLink,
} from "../../src/i18n/locale";
import { ownUiKeys } from "../../src/i18n/own-ui-texts";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import { injectConfigProviderContext } from "reka-ui";
import { getSiteContext } from "../../src/site/context";
import { createSite, type Site } from "../../src/site/site";
import type { LanguageConfig, PageContent, PageTree } from "../../src/site/types";
import { baseTheme } from "../../src/theme";
import { translationKeys } from "../../src/ui/.translations";
import { useTranslations } from "../../src/ui/translate";
import { lookup, TranslationsKey } from "../../src/ui/translate/context";
import { collectionOf } from "../collection";
import { serve, type Get } from "@vuesho/testing/serve";
import {
  collection,
  contextOf,
  i18nApp,
  i18nSite,
  languages,
  payloadOf,
  serveWithTheme,
} from "../sites";

const enCn = (options: Partial<I18nConfig<"en" | "cn">> = {}) =>
  defineI18n({ languages: ["en", "cn"], defaultLanguage: "en", ...options });

const dataOf = async (get: Get, lang: string): Promise<SiteData> =>
  (await get(toSiteDataPath(lang))).json();
const html = async (get: Get, path: string, headers: Record<string, string> = {}) =>
  (await get(path, { headers })).text();
const location = async (get: Get, path: string, headers: Record<string, string> = {}) => {
  const response = await get(path, { headers });
  expect(response.status).toBe(302);
  return response.headers.get("Location");
};
const alternates = (page: string) => page.match(/<link rel="alternate" hreflang[^>]*>/g) ?? [];

test("each language is at its prefix, with its own document, site data, views and translations", async () => {
  const site = i18nSite("default-locale", null);
  const install = await html(site, "/cn/guide/install");
  for (const tag of [
    '<html lang="zh-CN" dir="ltr">',
    '<div id="app">',
    "<title>安装 | 文档</title>",
    '<meta property="og:site_name" content="文档">',
  ]) {
    expect(install).toContain(tag);
  }
  expect(payloadOf(install)).toMatchObject({ lang: "cn", shared: ["/_vuesho/site/cn.json"] });
  expect(alternates(install)).toEqual([
    '<link rel="alternate" hreflang="en" href="https://example.com/guide/install">',
    '<link rel="alternate" hreflang="zh-CN" href="https://example.com/cn/guide/install">',
    '<link rel="alternate" hreflang="x-default" href="https://example.com/guide/install">',
  ]);
  expect(await html(site, "/guide/install")).toContain('<html lang="en" dir="ltr">');

  const data = await dataOf(site, "cn");
  expect(data).toMatchObject({
    i18n: {
      locale: "cn",
      defaultLanguage: "en",
      hideLocale: "default-locale",
      locales: [
        { locale: "en", name: "en" },
        { locale: "cn", name: "中文" },
      ],
      translations: {
        ...(await getUiTranslations()["zh-CN"]!()),
        "Search(search trigger)": "搜索",
      },
    },
    site: { name: "文档" },
    notFound: "/cn/404",
    layoutProps: { nav: { title: "文档", url: "/cn" } },
  });
  expect((data.tree.data as PageTree.Root).children.map((node) => node.name)).toContain("主页");
  expect((await dataOf(site, "en")).notFound).toBe("/404");
  expect((await site("/cn/guide/english-only")).status).toBe(404);
  const view: PageContent = await (await site(toPageDataPath("/cn/blog"))).json();
  expect(view).toMatchObject({ type: "blog", props: { lang: "cn" } });
  expect(alternates(await html(site, "/cn/blog"))).toHaveLength(3);
  expect((await site.build()).paths).toEqual(
    expect.arrayContaining(["/blog", "/cn/blog", "/cn", toSiteDataPath("cn")]),
  );
});

test("a page without a translation shows the fallback language at its own URL, canonical at the page it shows", async () => {
  const site = i18nSite("default-locale");
  const shown = await html(site, "/cn/guide/english-only");
  expect(shown).toContain('<link rel="canonical" href="https://example.com/guide/english-only">');
  expect(shown).toContain('<meta name="robots" content="noindex">');
  expect(alternates(shown)).toEqual([]);
  expect(alternates(await html(site, "/guide/english-only"))).toEqual([]);
  const ctx = getSiteContext();
  const page = ctx.getPage("/cn/guide/english-only")!;
  expect(page.path).toBe(ctx.getPage("/guide/english-only")!.path);
  expect(ctx.getFallbackOrigin(page)?.url).toBe("/guide/english-only");
  expect(ctx.getFallbackOrigin(ctx.getPage("/cn/guide/install")!)).toBeUndefined();
  expect(await (await site("/sitemap.xml")).text()).not.toContain("/cn/guide/english-only<");
});

test("the pages of the loader are the site's, with decoded URLs and their translations across sources", async () => {
  const content = collectionOf({
    "café.mdx": { title: "Café" },
    "café.cn.mdx": { title: "咖啡" },
  });
  const ctx = await contextOf(createSite(content.toSource(), { i18n: enCn() }));
  const [page] = ctx.getLoader().getPages("cn");
  expect(page).toBe(ctx.getPage("/cn/café"));
  expect(ctx.getPageTree("cn").children).toMatchObject([{ url: "/cn/café" }]);
  expect(ctx.getPageAlternates(page!)).toEqual([
    { lang: "en", url: "/en/café" },
    { lang: "cn", url: "/cn/café" },
  ]);

  const i18n = enCn({ parser: "dir" });
  const site = serveWithTheme(
    createSite(
      {
        en: collectionOf({ "en/guide.mdx": { title: "Guide" } }).toSource(),
        cn: collectionOf({ "cn/guide.mdx": { title: "指南" } }).toSource(),
      },
      { i18n },
    ).config({ site: { baseUrl: "https://example.com" } }),
  );
  expect(alternates(await html(site, "/cn/guide"))).toContain(
    '<link rel="alternate" hreflang="en" href="https://example.com/en/guide">',
  );
});

test('`baseDir` goes after the folder of a language with `parser: "dir"`, and two sources with one file fail', async () => {
  const i18n = enCn({ parser: "dir" });
  const docs = collectionOf({
    "en/guide.mdx": { title: "Guide" },
    "cn/guide.mdx": { title: "指南" },
  });
  const ctx = await contextOf(createSite(docs.toSource({ baseDir: "docs" }), { i18n }));
  expect(ctx.getPages().map((page) => [page.url, page.locale])).toEqual([
    ["/en/docs/guide", "en"],
    ["/cn/docs/guide", "cn"],
  ]);
  const other = collectionOf({ "en/docs/guide.mdx": { title: "Other" } });
  await expect(
    serveWithTheme(
      createSite({ a: docs.toSource({ baseDir: "docs" }), b: other.toSource() }, { i18n }),
    )("/"),
  ).rejects.toThrow('The sources "a" and "b" both have a file at "en/docs/guide.mdx"');
});

test("files of a custom source with their own `locale` are the languages of one path, and two in one language fail", async () => {
  const page = (locale: string, title: string) => ({
    type: "page" as const,
    path: "guide.md",
    locale,
    data: { title },
  });
  const files = [
    page("en", "Guide"),
    page("cn", "指南"),
    { ...page("en", "Only"), path: "only.md" },
  ];
  const ctx = await contextOf(
    createSite({ files }, { i18n: enCn({ hideLocale: "default-locale" }) }),
  );
  const guide = ctx.getPage("/cn/guide")!;
  expect(guide.data.title).toBe("指南");
  expect(ctx.getFallbackOrigin(guide)).toBeUndefined();
  expect(ctx.getFallbackOrigin(ctx.getPage("/cn/only")!)?.url).toBe("/only");
  await expect(
    serveWithTheme(createSite({ files: [page("en", "A"), page("en", "B")] }, { i18n: enCn() }))(
      "/",
    ),
  ).rejects.toThrow('The content source has two files at "guide.md" in the language "en"');
});

test("a translation without a title is named after its file, without its language", async () => {
  const content = collectionOf({
    "guide/getting-started.md": {},
    "guide/getting-started.cn.md": {},
  });
  const ctx = await contextOf(createSite(content.toSource(), { i18n: enCn() }));
  for (const url of ["/en/guide/getting-started", "/cn/guide/getting-started"]) {
    expect(ctx.getPage(url)?.data.title).toBe("Getting started");
  }
});

test("`site.languages` gives a language its label, tag, name and link, and an invalid tag fails", async () => {
  const site = (languages_: Record<string, LanguageConfig>, translations?: object) =>
    serveWithTheme(
      createSite(languages.toSource(), { i18n: enCn() }).config({
        site: { name: "Docs", languages: languages_ },
        ui: { translations },
      }),
    );
  const localesOf = async (get: Get) => (await dataOf(get, "en")).i18n?.locales;
  expect(await localesOf(site({ cn: { label: "中文", link: "https://cn.example.com" } }))).toEqual([
    { locale: "en", name: "en" },
    { locale: "cn", name: "中文", link: "https://cn.example.com" },
  ]);
  expect((await localesOf(site({ cn: { lang: "zh-CN" } })))?.[1]).toEqual({
    locale: "cn",
    name: "简体中文",
  });
  expect(
    await localesOf(
      site(
        { cn: { lang: "zh-CN" } },
        { en: { displayName: "English" }, cn: { displayName: "中文" } },
      ),
    ),
  ).toEqual([
    { locale: "en", name: "English" },
    { locale: "cn", name: "中文" },
  ]);
  await expect(site({ cn: { lang: "zh_CN" } })("/")).rejects.toThrow(
    'The language tag of "cn" is "zh_CN", which is not one',
  );
});

test("a key of `site.languages` outside the site's languages is an external language, which only the switch lists", async () => {
  const site = (
    languages_: Record<string, LanguageConfig>,
    options: { i18n?: I18nConfig } = { i18n: enCn() },
  ) =>
    serveWithTheme(
      createSite(languages.toSource(), options).config({
        site: { name: "Docs", languages: languages_ },
      }),
    );
  const linked = site({ ru: { label: "Русский (community)", link: "https://ru.example.com" } });
  const { i18n } = await dataOf(linked, "en");
  expect(i18n?.languages).toEqual(["en", "cn"]);
  expect(i18n?.locales?.map(({ locale }) => locale)).toEqual(["en", "cn", "ru"]);
  expect(i18n?.locales?.[2]).toEqual({
    locale: "ru",
    name: "Русский (community)",
    link: "https://ru.example.com",
  });
  expect((await linked("/ru/guide/install")).status).toBe(404);
  expect(alternates(await html(linked, "/en/guide/install")).join()).not.toContain("ru");
  expect((await linked.build()).paths.filter((path) => path.startsWith("/ru"))).toEqual([]);

  await expect(site({ ru: { label: "Русский" } })("/")).rejects.toThrow(
    'The language "ru" of `site.languages` isn\'t a language of the site: give it a `link` to the site in that language, which the language switch lists, or add it to `languages` of `defineI18n()` to have pages in it.',
  );
  await expect(
    site({ ru: { link: "https://ru.example.com", lang: "ru-RU" } })("/"),
  ).rejects.toThrow("remove `lang`");
});

test("a site without `i18n` lists its external languages after its own, with its paths unchanged", async () => {
  const site = (languages_: Record<string, LanguageConfig>) =>
    serveWithTheme(
      createSite(collection.toSource()).config({ site: { name: "Docs", languages: languages_ } }),
    );
  const linked = site({
    en: { label: "English" },
    ru: { label: "Русский (community)", link: "https://ru.example.com" },
  });
  const { i18n } = await dataOf(linked, "en");
  expect(i18n).toMatchObject({
    locale: "en",
    defaultLanguage: "en",
    hideLocale: "default-locale",
    languages: ["en"],
    locales: [
      { locale: "en", name: "English" },
      { locale: "ru", name: "Русский (community)", link: "https://ru.example.com" },
    ],
  });
  const app = { site: { i18n } };
  expect(resolveLanguageLink(app, "ru", "/guide/install")).toBe("https://ru.example.com");
  expect(resolveLanguageLink(app, "en", "/guide/install")).toBe("/guide/install");
  expect(resolveLanguage({ ...app, lang: "en" }, "/guide/install")).toBe("en");
  expect((await linked("/guide/install")).status).toBe(200);
  expect((await linked.build()).paths).not.toContain("/en/guide/install");
  expect((await dataOf(site({ en: { label: "English" } }), "en")).i18n?.locales).toBeUndefined();

  await expect(site({ ru: { label: "Русский" } })("/")).rejects.toThrow(
    'The language "ru" of `site.languages` isn\'t a language of the site: give it a `link` to the site in that language, which the language switch lists, or, for the site\'s own language, write it under "en".',
  );
});

test("a URL without a prefix redirects to the reader's language when none is hidden, by the language tags", async () => {
  const site = i18nSite("never", null);
  expect((await site("/en/guide/install")).status).toBe(200);
  expect((await site("/nope")).status).toBe(404);
  const accept = (value: string) => ({ "Accept-Language": value });
  for (const [path, value, to] of [
    ["/", "", "/en"],
    ["/guide/install?tab=npm", "zh-CN", "/cn/guide/install?tab=npm"],
    ["/", "en;q=0.5, zh;q=0.8", "/cn"],
    ["/", "zh;q=0, en;q=0.1", "/en"],
    ["/", "zh", "/cn"],
    ["/", "ZH-cn", "/cn"],
    ["/", "zh-TW", "/en"],
    ["/", "en-GB, zh-CN;q=0.5", "/en"],
    ["/", "*, zh-CN;q=0.5", "/en"],
    ["/guide/english-only", "zh-CN", "/en/guide/english-only"],
  ]) {
    const response = await site(path!, { headers: value ? accept(value) : {} });
    expect(response.headers.get("Location"), `${path} ${value}`).toBe(to);
    expect(response.headers.get("Vary")).toBe("Accept-Language");
  }
  const english = serveWithTheme(
    createSite(languages.toSource(), {
      i18n: defineI18n({ languages: ["en", "gb"], defaultLanguage: "en", hideLocale: "never" }),
    }).config({ site: { languages: { gb: { lang: "en-GB" } } } }),
  );
  expect(await location(english, "/", accept("en-GB"))).toBe("/gb");
  expect(await location(english, "/", accept("en-US"))).toBe("/en");
});

test("with the default language hidden, its prefix redirects to the URL without it, and the root of a language without a page to its home", async () => {
  const hidden = i18nSite("default-locale");
  expect((await hidden("/", { headers: { "Accept-Language": "zh-CN" } })).status).toBe(200);
  const response = await hidden("/en/guide/install");
  expect(response.headers.get("Location")).toBe("/guide/install");
  expect(response.headers.get("Vary")).toBeNull();
  expect(await location(hidden, "/en")).toBe("/");
  expect((await hidden("/en/nope")).status).toBe(404);

  const pages = collectionOf({
    "guide/install.mdx": { title: "Install" },
    "guide/install.cn.mdx": { title: "安装" },
  });
  const site = serveWithTheme(createSite(pages.toSource(), { i18n: enCn() }));
  expect(await location(site, "/cn")).toBe("/cn/guide/install");
  expect(await location(site, "/")).toBe("/en/guide/install");
  expect(await html(site.prerenderer, "/cn")).toContain(
    '<meta http-equiv="refresh" content="0; url=/cn/guide/install">',
  );
});

test("the build writes the redirect of the root as a document, whose script picks the language of the browser", async () => {
  const root = await i18nSite("never").prerenderer("/");
  expect(root.status).toBe(200);
  expect(root.headers.get("Content-Type")).toContain("text/html");
  const page = await root.text();
  expect(page).toContain('<meta http-equiv="refresh" content="0; url=/en">');
  expect(page).toContain('<link rel="canonical" href="https://example.com/en">');
  const script = /<script>(.*?)<\/script>/s.exec(page)![1]!;
  const pick = (browser: string[], search = "") => {
    const replace = vi.fn();
    new Function("location", "navigator", script)(
      { replace, search, hash: "" },
      { languages: browser },
    );
    return replace.mock.calls[0]![0] as string;
  };
  expect(pick(["zh-CN", "en"], "?from=x")).toBe("/cn?from=x");
  expect(pick(["zh"])).toBe("/cn");
  expect(pick(["en-US", "zh-CN"])).toBe("/en");
  expect(pick(["fr"])).toBe("/en");
  expect(await html(i18nSite("default-locale").prerenderer, "/")).not.toContain("<script>location");
});

test('with `hideLocale: "always"`, a URL shows the language of the cookie, then of `Accept-Language`', async () => {
  const site = i18nSite("always");
  const plain = await site("/guide/install");
  expect(plain.headers.get("Vary")).toBe("Accept, Cookie, Accept-Language");
  expect(await plain.text()).toContain('<html lang="en" dir="ltr">');
  expect(await html(site, "/guide/install", { "Accept-Language": "zh-CN,en;q=0.5" })).toContain(
    '<html lang="zh-CN" dir="ltr">',
  );
  const picked = await html(site, "/guide/install", {
    "Accept-Language": "en",
    Cookie: "theme=dark; FD_LOCALE=cn",
  });
  expect(picked).toContain("<title>安装 | 文档</title>");
  expect(payloadOf(picked).loaded).toHaveProperty([toPageDataPath("/cn/guide/install")]);
  expect(picked).toContain('<link rel="canonical" href="https://example.com/guide/install">');
  expect(picked).not.toContain("hreflang");
  expect(await html(site, "/guide/install", { Cookie: "FD_LOCALE=fr" })).toContain(
    '<html lang="en" dir="ltr">',
  );
  const cn = { Cookie: "FD_LOCALE=cn" };
  expect(await html(site, "/", cn)).toContain("<h1>主页</h1>");
  const missing = await site("/nope", { headers: cn });
  expect(missing.status).toBe(404);
  expect(await missing.text()).toContain('<html lang="zh-CN" dir="ltr">');
  expect(await html(site, "/guide/english-only", cn)).toContain('<html lang="zh-CN" dir="ltr">');

  const prefixed = await site("/cn/guide/install?tab=1");
  expect(prefixed.headers.get("Location")).toBe("/guide/install?tab=1");
  expect(prefixed.headers.get("Set-Cookie")).toBe("FD_LOCALE=cn; Path=/; SameSite=Lax");
  expect(await location(site, "/en")).toBe("/");
  const data = await site(toPageDataPath("/cn/guide/install"));
  expect(data.headers.get("Vary")).toBeNull();
  expect(((await data.json()) as PageContent).pageData.title).toBe("安装");
  expect((await dataOf(site, "cn")).i18n?.hideLocale).toBe("always");
  const sitemap = await (await site("/sitemap.xml")).text();
  expect(sitemap.match(/<loc>https:\/\/example\.com\/guide\/install<\/loc>/g)).toHaveLength(1);
  expect(sitemap).not.toContain("hreflang");
});

test('with `hideLocale: "always"`, the build generates no page, a static output fails, and `cookieName` names the cookie', async () => {
  const i18n = enCn({ hideLocale: "always" });
  const server = serve(createSite(languages.toSource(), { i18n }), { base: "/docs/" });
  const { paths, files } = await server.build();
  expect(paths).not.toContain("/docs/guide/install");
  expect([...files.keys()].filter((file) => file.endsWith(".html"))).toEqual([]);
  expect(paths).toContain(`/docs${toPageDataPath("/cn/guide/install")}`);
  const cn = await server("/docs/cn");
  expect(cn.headers.get("Set-Cookie")).toBe("FD_LOCALE=cn; Path=/docs; SameSite=Lax");
  expect(cn.headers.get("Location")).toBe("/docs/");
  await expect(
    serve(createSite(languages.toSource(), { i18n }), { static: true }).build(),
  ).rejects.toThrow('`i18n.hideLocale` is "always"');

  const named = serveWithTheme(
    createSite(languages.toSource(), { i18n: enCn({ hideLocale: "always", cookieName: "LANG" }) }),
  );
  expect((await named("/cn")).headers.get("Set-Cookie")).toBe("LANG=cn; Path=/; SameSite=Lax");
  expect(await html(named, "/guide/install", { Cookie: "LANG=cn" })).toContain(
    "<title>安装</title>",
  );
  expect(await html(named, "/guide/install", { Cookie: "FD_LOCALE=cn" })).toContain(
    '<html lang="en" dir="ltr">',
  );
});

test("a language gets the packs of its tag, then of its prefix, then `*`, under the site's texts", async () => {
  const zh = await getUiTranslations()["zh-CN"]!();
  const site = (lang: string, translations?: Record<string, Record<string, string>>) =>
    serveWithTheme(
      createSite(languages.toSource(), { i18n: enCn() })
        .plugins({
          name: "greeting",
          translations: {
            "*": { "Search(search dialog)": "Find in the docs" },
            "zh-CN": { "Hello(greeting)": "你好", "Search(search dialog)": "搜索文档" },
          },
        })
        .config({ site: { languages: { cn: { lang } } }, ui: { translations } }),
    );
  const textsOf = async (get: Get, lang: string) => (await dataOf(get, lang)).i18n?.translations;
  const plain = site("zh-cn");
  expect(await textsOf(plain, "cn")).toEqual({
    ...zh,
    "Hello(greeting)": "你好",
    "Search(search dialog)": "搜索文档",
  });
  expect(await textsOf(plain, "en")).toEqual({ "Search(search dialog)": "Find in the docs" });
  const notFound = getSiteContext()
    .getPageRoutes()
    .find((route) => route.path === "/cn/404")!;
  expect(notFound.data.title).toBe(zh["Page Not Found(404 not found page)"]);
  const own = site("zh-CN", { cn: { "Search(search trigger)": "搜索", "Hello(greeting)": "嗨" } });
  expect(await textsOf(own, "cn")).toMatchObject({
    "Search(search trigger)": "搜索",
    "Hello(greeting)": "嗨",
  });
  expect(await textsOf(site("zh-TW-x-hk"), "cn")).toEqual({
    ...(await getUiTranslations()["zh-TW"]!()),
    "Search(search dialog)": "Find in the docs",
  });
  const japanese = serveWithTheme(
    createSite(collection.toSource()).config({ site: { lang: "ja-JP" } }),
  );
  expect(await textsOf(japanese, "ja-JP")).toEqual(await getUiTranslations().ja!());
});

test("a transformer of the page tree reads the texts of the tree's language, or of the site without `i18n`", async () => {
  const namesOf = async (get: Get, lang: string) =>
    ((await dataOf(get, lang)).tree.data as PageTree.Root).children.flatMap((node) =>
      node.type === "page" ? [node.name] : [],
    );
  const translated = serveWithTheme(
    createSite(languages.toSource(), { i18n: enCn() })
      .plugins({
        name: "beta",
        translations: { "zh-CN": { "Beta(badge)": "测试版" } },
        transformPageTree: {
          file(node) {
            return {
              ...node,
              name: `${String(node.name)} (${this.texts["Beta(badge)"] ?? "Beta"})`,
            };
          },
        },
      })
      .config({ site: { languages: { cn: { lang: "zh-CN" } } } }),
  );
  expect(await namesOf(translated, "en")).toEqual(["Home (Beta)"]);
  expect(await namesOf(translated, "cn")).toEqual(["主页 (测试版)"]);
  const japanese = serveWithTheme(
    createSite(collection.toSource(), {
      pageTree: {
        transformers: [
          {
            file(node) {
              return { ...node, name: this.texts["Search(search trigger)"]! };
            },
          },
        ],
      },
    }).config({ site: { lang: "ja" } }),
  );
  expect(await namesOf(japanese, "ja")).toEqual([
    (await getUiTranslations().ja!())["Search(search trigger)"],
  ]);
});

test("the language sets the direction of the text, for the document and the UI", async () => {
  const site = (lang: string, options = {}) =>
    serve(
      createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] }).config({
        site: { lang },
      }),
      options,
    );
  expect(await html(site("ar"), "/")).toContain('<html lang="ar" dir="rtl">');
  expect((await dataOf(site("ar"), "ar")).dir).toBe("rtl");
  expect(await html(site("he-IL"), "/")).toContain('dir="rtl"');
  const Direction = defineComponent({
    props: { page: { type: Object, required: true } },
    setup() {
      const { dir } = injectConfigProviderContext();
      return () => h("p", dir?.value);
    },
  });
  const app = site("ar", {
    app: { theme: { extends: baseTheme, layouts: { default: Direction } } },
  });
  expect(await html(app, "/")).toContain("<p>rtl</p>");
});

test("`localizePath()` of `useSite()` writes a path as the server does, and fails on a language the site lacks", async () => {
  const localized = async (site: Site, url: string, calls: [string, string][]) => {
    const Probe = defineComponent({
      props: { page: { type: Object, required: true } },
      setup() {
        const { localizePath } = useSite();
        const results = calls.map(([lang, path]) => {
          try {
            return localizePath(lang, path);
          } catch (error) {
            return (error as Error).message;
          }
        });
        return () => h("pre", JSON.stringify(results));
      },
    });
    const page = await html(serve(site, { app: { theme: { layouts: { default: Probe } } } }), url);
    return JSON.parse(/<pre>(.*?)<\/pre>/.exec(page)![1]!.replaceAll("&quot;", '"'));
  };
  const calls: [string, string][] = [
    ["en", "/"],
    ["cn", "/guide/install"],
  ];
  expect(await localized(i18nApp("never"), "/cn", calls)).toEqual(["/en", "/cn/guide/install"]);
  expect(await localized(i18nApp("default-locale"), "/", calls)).toEqual([
    "/",
    "/cn/guide/install",
  ]);
  expect(
    await localized(createSite(collection.toSource()), "/", [
      ["en", "/guide"],
      ["cn", "/guide"],
    ]),
  ).toEqual([
    "/guide",
    '[Vuesho] `localizePath()` was given "cn", which is not a language of the site: its languages are "en".',
  ]);
});

test("the packs have a text for every key of the UI and of Vuesho's own texts, which the UI finds under their keys", async () => {
  const keys = [...translationKeys, ...ownUiKeys] as UIKey[];
  for (const [tag, load] of Object.entries(getUiTranslations())) {
    expect(Object.keys(await load()).sort(), tag).toEqual([...keys].sort());
  }
  for (const name of ["heading", "backReference"] as const) {
    const { text, notes } = FOOTNOTE_TEXTS[name];
    expect(lookup({ [FOOTNOTE_KEYS[name]]: "translated" }, text, [...notes])).toBe("translated");
  }
  const seen: unknown[] = [];
  const Probe = defineComponent(() => {
    const t = useTranslations({ note: "button" });
    return () => (seen.push(t.translations, t("Search")), null);
  });
  const app = createSSRApp({ render: () => h(Probe) });
  app.provide(TranslationsKey, ref({ "Search(button)": "Buscar" }));
  await renderToString(app);
  expect(seen).toEqual([{ "Search(button)": "Buscar" }, "Buscar"]);
});

test('with `hideLocale: "always"`, `addBasePath()` and `absoluteUrl()` drop the prefix of a page, and a file keeps it', async () => {
  await i18nSite("always")("/");
  const ctx = getSiteContext();
  expect(ctx.addBasePath("/cn/guide/install")).toBe("/guide/install");
  expect(ctx.addBasePath("/cn/llms.txt")).toBe("/cn/llms.txt");
  expect(ctx.absoluteUrl("/cn/guide/install")).toBe("https://example.com/guide/install");
});

test("`ui.layoutProps` as a function of the language gives each language its own props", async () => {
  const site = createSite(languages.toSource(), {
    i18n: defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" }),
  }).config({
    ui: { layoutProps: ({ lang }) => ({ links: [{ text: `Blog ${lang}`, url: "/blog" }] }) },
  });
  const get = serve(site);
  for (const lang of ["en", "cn"]) {
    const data = (await (await get(toSiteDataPath(lang))).json()) as SiteData;
    expect(data.layoutProps.links).toEqual([{ text: `Blog ${lang}`, url: "/blog" }]);
  }
});

describe("the language that `Accept-Language` prefers", () => {
  const negotiate = (header: string, languages: string[]) =>
    negotiateLanguage(
      header,
      languages.map((tag) => [tag, tag] as const),
      undefined,
    );

  test("is a language the header accepts, or none", () => {
    expect(negotiate("fr", ["en", "fr", "cn"])).toBe("fr");
    expect(negotiate("de", ["en", "fr"])).toBeUndefined();
    expect(negotiate("", ["en", "fr"])).toBeUndefined();
  });

  test("goes by quality, then by the order of the header", () => {
    expect(negotiate("fr;q=0.8, en", ["fr", "en"])).toBe("en");
    expect(negotiate("en; q=0.5, fr", ["en", "fr"])).toBe("fr");
    expect(negotiate("fr-CA, en", ["en", "fr"])).toBe("fr");
    expect(negotiate("en-US, fr-FR, en-GB", ["fr", "en"])).toBe("en");
    expect(negotiate("en-US, zh-Hant-TW", ["zh-Hant", "en"])).toBe("en");
  });

  test("matches prefixes both ways, and prefers the closest language", () => {
    expect(negotiate("en", ["en-US", "fr"])).toBe("en-US");
    expect(negotiate("en-US", ["en", "fr"])).toBe("en");
    expect(negotiate("zh-Hant", ["en", "zh-Hans-CN", "zh-Hant-TW"])).toBe("zh-Hant-TW");
    expect(negotiate("zh-Hant-TW", ["zh", "zh-Hant", "zh-Hans"])).toBe("zh-Hant");
    expect(negotiate("en", ["eng"])).toBeUndefined();
  });

  test("takes the quality of the closest range of a language", () => {
    expect(negotiate("en", ["en-US", "en"])).toBe("en");
    expect(negotiate("en-US, en;q=0.9", ["en", "en-US"])).toBe("en-US");
    expect(negotiate("zh, zh-Hant;q=0.5, ja;q=0.8", ["zh-Hant-TW", "ja"])).toBe("ja");
    expect(negotiate("en-US;q=0.5, en-Latn, fr;q=0.8", ["fr", "en"])).toBe("en");
  });

  test("rejects a language of quality 0", () => {
    expect(negotiate("en;q=0, *", ["en", "fr"])).toBe("fr");
    expect(negotiate("*;q=0, fr", ["en", "fr"])).toBe("fr");
    expect(negotiate("en, en-US;q=0", ["en-US"])).toBeUndefined();
    expect(negotiate("en;q=0, en-US", ["en-US"])).toBe("en-US");
    expect(negotiate("zh, zh-Hant;q=0", ["zh-Hant-TW", "zh-Hans-CN"])).toBe("zh-Hans-CN");
  });

  test("ignores a malformed range, and reads tags and `q` in any case", () => {
    expect(negotiate("en;q=abc, fr;q=0.5", ["en", "fr"])).toBe("fr");
    expect(negotiate("en;q=2, fr;q=0.5", ["en", "fr"])).toBe("fr");
    expect(negotiate(" , ;q=1, fr", ["en", "fr"])).toBe("fr");
    expect(negotiate("EN-us; Q=0.5", ["en-US"])).toBe("en-US");
  });

  test("runs from its source alone, as the redirect page of a static output embeds it", () => {
    const run = new Function(`return (${negotiateLanguage.toString()})(...arguments)`);
    expect(
      run(
        "zh-Hant-TW,en",
        [
          ["zh", "/zh/"],
          ["zh-Hant", "/tw/"],
        ],
        "/",
      ),
    ).toBe("/tw/");
  });
});

function readUiKeys(dir: string): { file: string; key: string }[] {
  const out: { file: string; key: string }[] = [];

  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !/\.(vue|ts)$/.test(entry.name)) continue;

    const file = path.join(entry.parentPath, entry.name);
    const code = readFileSync(file, "utf8");
    const translations = /const t = useTranslations\((?:\{\s*note:\s*"([^"]+)"\s*\})?\)/.exec(code);
    if (!translations) continue;

    const defaultNote = translations[1];

    for (const call of code.matchAll(/(?<![\w.$])t\(/g)) {
      let end = call.index + 2;
      for (let depth = 1; depth > 0; end++) {
        if (code[end] === "(") depth++;
        else if (code[end] === ")") depth--;
      }
      const args = code.slice(call.index + 2, end - 1);
      const text = /^\s*(["'])(.*?)\1/.exec(args)?.[2];
      expect(text, `a call of \`t()\` in ${file} without a literal text: ${args}`).toBeDefined();

      const note = /note:\s*(["'])(.*?)\1/.exec(args)?.[2];
      out.push({
        file,
        key: `${text}${defaultNote ? `(${defaultNote})` : ""}${note ? `(${note})` : ""}`,
      });
    }
  }

  return out;
}

test("every text of the UI has a key of the packs, or of the texts that Vuesho translates itself", () => {
  const known = new Set<string>([...translationKeys, ...ownUiKeys]);
  const dir = path.join(import.meta.dirname, "../../src/ui");
  const keys = readUiKeys(dir);

  expect(keys.length).toBeGreaterThan(50);
  expect(keys.filter(({ key }) => !known.has(key))).toEqual([]);
});
