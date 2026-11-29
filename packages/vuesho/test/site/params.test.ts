import { h } from "vue";
import { MdRoot } from "../../src/app/outputs";
import { expect, test } from "vitest";
import { getSiteContext } from "../../src/site/context";
import { toPageDataPath } from "../../src/pages/app-data";
import { createSite } from "../../src/site/site";
import type { PageContent } from "../../src/site/types";
import { defineI18n } from "../../src/i18n/index";
import { llmsPlugin } from "../../src/plugins/llms.txt";
import { collectionFrom, collectionOf, filesOf } from "../collection";
import { serve } from "@vuesho/testing/serve";

const content = async (get: ReturnType<typeof serve>, path: string): Promise<PageContent> =>
  (await get(encodeURI(toPageDataPath(path)))).json();

test("a dynamic file is a page per params, and a file at a literal path wins", async () => {
  const site = serve(
    createSite(
      collectionOf({
        "[framework]/meta.json": { staticParams: [{ framework: "waku" }, { framework: "astro" }] },
        "[framework]/deploy.md": { title: "Deploy" },
        // This file is a page only for the values that both its folder and its frontmatter list.
        "[framework]/adapters.md": { title: "Adapters", staticParams: [{ framework: "astro" }] },
        "astro/deploy.md": { title: "Deploy on Astro" },
      }).toSource(),
    ),
  );

  const waku = await content(site, "/waku/deploy");
  expect(waku).toMatchObject({ kind: "content", params: { framework: "waku" } });
  expect(waku.pageData.title).toBe("Deploy");
  expect(await content(site, "/astro/deploy")).toMatchObject({
    params: {},
    pageData: { title: "Deploy on Astro" },
  });
  expect(await content(site, "/astro/adapters")).toMatchObject({ params: { framework: "astro" } });
  expect((await site(toPageDataPath("/waku/adapters"))).status).toBe(404);

  const pages = getSiteContext().getPages();
  expect(pages.map((page) => page.url).sort()).toEqual([
    "/astro/adapters",
    "/astro/deploy",
    "/waku/deploy",
  ]);
  expect((await site.build()).paths).toEqual(
    expect.arrayContaining(["/waku/deploy", "/astro/deploy", "/astro/adapters"]),
  );
});

test("a folder whose values nothing lists stays a folder of that name", async () => {
  const site = serve(createSite(collectionOf({ "[slug]/page.md": { title: "Page" } }).toSource()));
  expect(await content(site, "/[slug]/page")).toMatchObject({ params: {} });
});

test("the pages of a dynamic file are each a page in every language: their own translations and fallbacks", async () => {
  const i18n = defineI18n({
    languages: ["en", "cn"],
    defaultLanguage: "en",
    hideLocale: "default-locale",
  });
  const site = serve(
    createSite(
      collectionOf({
        "[framework]/meta.json": { staticParams: [{ framework: "waku" }, { framework: "astro" }] },
        "[framework]/deploy.md": { title: "Deploy" },
        "[framework]/deploy.cn.md": { title: "部署" },
        "[framework]/guide.md": { title: "Guide" },
      }).toSource(),
      { i18n },
    ).config({ site: { baseUrl: "https://example.com" } }),
  );

  const html = await (await site("/astro/deploy")).text();
  expect(html).toContain('hreflang="cn" href="https://example.com/cn/astro/deploy"');
  expect(html).not.toContain("/cn/waku/deploy");
  expect((await content(site, "/cn/waku/deploy")).pageData).toMatchObject({ title: "部署" });

  const ctx = getSiteContext();
  for (const framework of ["waku", "astro"]) {
    const page = ctx.getPage(`/cn/${framework}/guide`)!;
    expect(ctx.getFallbackOrigin(page)?.url).toBe(`/${framework}/guide`);
    expect((await content(site, `/cn/${framework}/guide`)).pageData.noindex).toBe(true);
  }
  expect(ctx.getFallbackOrigin(ctx.getPage("/cn/astro/deploy")!)).toBeUndefined();
});

test("the data of a file at each params, which the build ran from code, is the data of each page and folder", async () => {
  const at = (entries: Record<string, object>) => ({
    "~at": Object.fromEntries(
      Object.entries(entries).map(([framework, data]) => [JSON.stringify({ framework }), data]),
    ),
  });
  const site = serve(
    createSite(
      collectionOf({
        // This stands for the data module that the build writes for a `meta.ts`.
        "[framework]/meta.json": {
          staticParams: [{ framework: "waku" }, { framework: "astro" }],
          ...at({ waku: { title: "Waku", pages: ["index"] }, astro: { title: "Astro" } }),
        },
        "[framework]/index.md": {
          title: "Quick Start",
          ...at({
            waku: { title: "Quick Start", description: "Start on Waku." },
            astro: { title: "Quick Start", description: "Start on Astro." },
          }),
        },
      }).toSource(),
    ),
  );
  expect((await content(site, "/astro")).pageData.description).toBe("Start on Astro.");
  // The `data` of a page holds its own values, without the table of every params.
  expect(await content(site, "/waku")).toHaveProperty("data", {
    title: "Quick Start",
    description: "Start on Waku.",
  });
  const tree = getSiteContext().getPageTree();
  expect(tree.children.map((node) => node.name).sort()).toEqual(["Astro", "Waku"]);
});

test("a param whose values nothing lists for a page fails when the site starts, naming the file", async () => {
  const site = serve(
    createSite(
      collectionOf({
        "[framework]/meta.json": { staticParams: [{ framework: "waku" }] },
        "[framework]/[version]/notes.md": { title: "Notes" },
      }).toSource(),
    ),
  );
  await expect(site("/waku")).rejects.toThrow(
    'No value of "[version]" is listed for "[framework]/[version]/notes.md"',
  );
});

test("the Markdown of a page is a function of its params, and of the custom props of `getPage()`", async () => {
  const files = filesOf({
    "[framework]/meta.json": { staticParams: [{ framework: "waku" }, { framework: "astro" }] },
    "[framework]/deploy.md": { title: "Deploy" },
  });
  // The outputs component the compiler writes for `## On {{ framework }}` and `Deploy on {{ framework }}` with a version
  // when it has one.
  files.pages.load["./[framework]/deploy.md"] = async () => ({
    default: () => null,
    outputs: (props: { framework: string; version?: string }) =>
      h(MdRoot, null, () => [
        h("h2", { "data-key": "0||" }, [
          h("vuesho-slug", `On ${props.framework}`),
          `On ${props.framework}`,
        ]),
        h("p", `Deploy on ${props.framework}${props.version ? ` ${props.version}` : ""}.`),
      ]),
  });
  const site = serve(createSite(collectionFrom(files).toSource()).plugins(llmsPlugin()));
  expect(await (await site("/waku/deploy.md")).text()).toBe(
    "# Deploy\n\n## On waku [#on-waku]\n\nDeploy on waku.\n",
  );
  expect(await (await site("/astro/deploy.md")).text()).toBe(
    "# Deploy\n\n## On astro [#on-astro]\n\nDeploy on astro.\n",
  );

  expect(await content(site, "/astro/deploy")).toHaveProperty("toc", [
    { title: "On astro", url: "#on-astro", depth: 2 },
  ]);
  const ctx = getSiteContext();
  expect(await ctx.getPageStructuredData(ctx.getPage("/waku/deploy")!)).toEqual({
    headings: [{ id: "on-waku", content: "On waku" }],
    contents: [{ heading: "on-waku", content: "Deploy on waku." }],
  });
  const variant = ctx.getPage("/waku/deploy", { props: { version: "v2" } })!;
  expect(await ctx.getPageText(variant)).toBe("## On waku [#on-waku]\n\nDeploy on waku v2.\n");
  expect(await ctx.getPageText(ctx.getPage("/waku/deploy")!)).toBe(
    "## On waku [#on-waku]\n\nDeploy on waku.\n",
  );
});

test("the data of a page of a dynamic file follows its params, and the custom props of `getPage()`", async () => {
  await serve(
    createSite({
      files: [
        {
          type: "page",
          path: "[framework]/deploy.md",
          data: { title: "Deploy", staticParams: [{ framework: "waku" }] },
          dataAt: (params, custom) => ({
            title: [`Deploy on ${params.framework}`, custom?.props.version]
              .filter(Boolean)
              .join(" "),
          }),
        },
      ],
    }),
  )("/waku/deploy");
  const ctx = getSiteContext();
  expect(ctx.getPage("/waku/deploy")?.data.title).toBe("Deploy on waku");
  const variant = ctx.getPage("/waku/deploy", { props: { version: "v2" } });
  expect(variant).toMatchObject({ data: { title: "Deploy on waku v2" }, props: { version: "v2" } });
});
