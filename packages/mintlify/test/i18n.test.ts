import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test, vi } from "vitest";
import { createSite, getSiteContext, type Site } from "vuesho/config";
import { createFetchHandler } from "vuesho/server";
import { createMintlify } from "../src";

const docs = {
  name: "Docs",
  colors: { primary: "#000000" },
  search: { prompt: "Find" },
  banner: { content: "Hello" },
  navbar: { links: [{ label: "Blog", href: "/blog" }] },
  footer: { socials: { github: "https://github.com/example" } },
  navigation: {
    languages: [
      { language: "en", default: true, pages: ["index"] },
      {
        language: "cn",
        pages: ["cn/index"],
        banner: { content: "你好", type: "warning" },
        navbar: { links: [{ label: "博客", href: "/zh/blog" }] },
        footer: { links: [{ header: "资源", items: [{ label: "博客", href: "/zh/blog" }] }] },
      },
    ],
  },
};
const root = mkdtempSync(path.join(os.tmpdir(), "vuesho-mintlify-"));
writeFileSync(path.join(root, "docs.json"), JSON.stringify(docs));
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("`createMintlify()` gives the languages of docs.json, renamed by `localeMap`, with their names", () => {
  const { i18n, languages } = createMintlify({ root, localeMap: { cn: "zh" } });
  expect(i18n).toEqual({ languages: ["en", "zh"], defaultLanguage: "en" });
  expect(languages).toEqual({ en: { label: "English" }, zh: { label: "Chinese" } });
  expect(createMintlify({ root, localeMap: { cn: "zh" }, defaultLanguage: "cn" }).i18n).toEqual({
    languages: ["en", "zh"],
    defaultLanguage: "zh",
  });
  expect(() => createMintlify({ root, defaultLanguage: "fr" })).toThrow(
    '`defaultLanguage` "fr" of `createMintlify()` is no language of `navigation.languages` in docs.json: give one of "en", "cn".',
  );
});

test("without `navigation.languages`, the site has one language", () => {
  const plain = fileURLToPath(new URL("./fixtures", import.meta.url));
  const { i18n, languages } = createMintlify({ root: plain });
  expect(i18n).toBeUndefined();
  expect(languages).toBeUndefined();
});

/** The server of a site, which a test requests as a browser does. */
function serve(site: Site) {
  const fetch = createFetchHandler({ site });
  return (path: string) => fetch(new Request(`http://localhost${path}`));
}

/** A site of the languages of docs.json, with `cn` as `zh`. */
function siteOf() {
  const mintlify = createMintlify({ root, localeMap: { cn: "zh" } });
  return createSite(
    {
      files: [
        { type: "page", path: "en/index.md", data: { title: "Home" } },
        { type: "page", path: "zh/index.md", data: { title: "首页" } },
        { type: "page", path: "zh/other.md", data: { title: "其他" } },
      ],
    },
    { i18n: { ...mintlify.i18n!, parser: "dir" } },
  )
    .plugins(mintlify.plugin())
    .config({ site: { languages: mintlify.languages } });
}

test("each language has the navigation, the navbar, the banner, the footer and the search placeholder of docs.json", async () => {
  const fetch = serve(siteOf());
  await fetch("/");
  const ctx = getSiteContext();
  // The navigation of `cn` names its page with the folder of the language, which the page tree doesn't have.
  expect(ctx.getPageTree("zh").children).toEqual([expect.objectContaining({ name: "首页" })]);
  expect(ctx.translations.zh?.["Search(search dialog)"]).toBe("Find");
  expect(ctx.getSite("zh").label).toBe("Chinese");
  // A language has its own navbar, or else that of the root.
  expect((await ctx.getLayoutProps({ lang: "zh" })).links).toMatchObject([
    { text: "博客", url: "/zh/blog" },
  ]);
  expect((await ctx.getLayoutProps({ lang: "en" })).links).toMatchObject([
    { text: "Blog", url: "/blog" },
  ]);
  // The banner and the footer of a language are its own, or else those of the root, each with the colors of its banner.
  const colorsOf = (background: string) => ({
    light: { background, text: "#ffffff" },
    dark: { background, text: "#ffffff" },
  });
  expect(await (await fetch("/_mintlify.json")).json()).toEqual({
    en: {
      banner: { content: "Hello", colors: colorsOf("#000000") },
      footer: { socials: { github: "https://github.com/example" } },
    },
    zh: {
      banner: { content: "你好", colors: colorsOf("#d97706") },
      footer: { links: [{ header: "资源", items: [{ label: "博客", href: "/zh/blog" }] }] },
    },
  });
});

test("a site without the `i18n` of docs.json warns, naming the fix", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const site = createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] });
  await serve(site.plugins(createMintlify({ root }).plugin()))("/");
  expect(warn).toHaveBeenCalledWith(
    "[Vuesho] docs.json has `navigation.languages`, while the site has no `i18n`: give `createSite()` the `i18n` of `createMintlify()`.",
  );
  warn.mockRestore();
});
