import { describe, expect, test } from "vitest";
import { createSite, llmsPlugin, type Plugin } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { webmcpPlugin } from "@vuesho/ai/webmcp";
import createStaticSearch from "../src/search";
import { serve } from "@vuesho/testing/serve";

// The routes `search_docs` of WebMCP searches with: an index per language on a static site, an API on demand, and the
// values of each language, which the browser searches them by.

const files = [
  { type: "page", path: "index.md", data: { title: "Home" } },
  { type: "page", path: "install.md", data: { title: "Install", description: "Set it up." } },
  { type: "page", path: "install.cn.md", data: { title: "安装" } },
];
const content: Plugin = {
  name: "content",
  getPageText: (page) =>
    page.url.endsWith("/install") ? "运行安装程序。Run the installer." : "Other.",
};
const i18n = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" });

/** a site of a static source, a list of files, or of a dynamic one, a function of them */
const site = (dynamic: boolean) =>
  serve(
    createSite({ files: (dynamic ? () => files : files) as never }, { i18n }).plugins(
      content,
      llmsPlugin(),
      webmcpPlugin(),
    ),
  );

describe("a static site", () => {
  test("the build writes the index of each language, which the browser searches", async () => {
    const get = site(false);
    expect((await (await get("/_ai/webmcp.json")).json()).index).toEqual({ type: "static" });
    const cn = await (await get("/_ai/search/cn.json")).json();
    expect(cn.lang).toBe("cn");
    // the words of Chinese text, which has no spaces, are split
    expect(await (await createStaticSearch(cn))("安装", {})).toEqual([
      { id: "/cn/install", url: "/cn/install", type: "page", content: "安装" },
    ]);
    const en = await (await get("/_ai/search/en.json")).json();
    expect((await (await createStaticSearch(en))("installer", {})).map(({ id }) => id)).toEqual([
      "/en/install",
      "/en/install#0",
    ]);
    expect((await get("/_ai/search/fr.json")).status).toBe(404);
    expect((await get("/_ai/search/en?query=x")).status).toBe(404);
  });
});

test("the pages `read_page` reads are those agents read, each with its Markdown", async () => {
  const get = site(false);
  expect((await (await get("/_ai/webmcp.json")).json()).pages).toEqual([
    { path: "/en", markdownUrl: "/en.md" },
    { path: "/en/install", markdownUrl: "/en/install.md" },
    { path: "/cn/install", markdownUrl: "/cn/install.md" },
  ]);
});

describe("a site on demand", () => {
  test("the API searches a language", async () => {
    const get = site(true);
    expect((await (await get("/_ai/webmcp.json")).json()).index).toEqual({ type: "fetch" });
    // as the search dialog lists them: a page, with its description as a text of the page
    const results = await (await get("/_ai/search/en?query=installer")).json();
    expect(results).toEqual([
      { id: "/en/install", url: "/en/install", type: "page", content: "Install" },
      { id: "/en/install#0", url: "/en/install", type: "text", content: "Set it up." },
    ]);
    expect(await (await get("/_ai/search/cn?query=x")).json()).toEqual([]);
    expect((await get("/_ai/search/fr?query=x")).status).toBe(404);
  });

  test("an index that failed to build is built again on the next search", async () => {
    let fail = true;
    const flaky: Plugin = {
      name: "content",
      getPageText(page) {
        if (fail) throw new Error("The source is down.");
        return page.url.endsWith("/install") ? "Run the installer." : "Other.";
      },
    };
    const get = serve(
      createSite({ files: (() => files) as never }, { i18n }).plugins(
        flaky,
        llmsPlugin(),
        webmcpPlugin(),
      ),
    );
    await expect(get("/_ai/search/en?query=installer")).rejects.toThrow("The source is down.");
    fail = false;
    expect((await (await get("/_ai/search/en?query=installer")).json())[0]).toEqual({
      id: "/en/install",
      url: "/en/install",
      type: "page",
      content: "Install",
    });
  });

  test("a static output generates the index, as it generates every page", async () => {
    const get = serve(
      createSite({ files: (() => files) as never }).plugins(content, llmsPlugin(), webmcpPlugin()),
      { static: true },
    );
    const { files: built } = await get.build();
    expect(built.has("/_ai/search/en.json")).toBe(true);
    expect(built.has("/_ai/webmcp.json")).toBe(true);
  });
});
