import { expect, test, vi } from "vitest";
import { createSite, llmsPlugin } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createSanity, sanityPlugin, type SanityBodyProps } from "../src";
import { toTableOfContents } from "../src/portable-text";
import { fakeSanity, guideBody } from "./fixtures/sanity";

function siteOf(fake = fakeSanity(), staleTime?: number) {
  const sanity = createSanity({ client: fake.client, docType: "docs" });
  const source = sanity.source({ staleTime, data: (doc) => ({ created: doc._createdAt }) });
  const get = serve(createSite(source).plugins(sanityPlugin(), llmsPlugin()));
  return { fake, sanity, get };
}

test("the title of a heading keeps its code, emphasis, strong and struck text, and the text of a link", () => {
  const span = (text: string, marks: string[] = []) => ({ _type: "span", _key: text, text, marks });
  const heading = {
    _type: "block",
    _key: "h",
    style: "h2",
    markDefs: [{ _type: "link", _key: "l", href: "/install" }],
    children: [
      span("Run "),
      span("init", ["code"]),
      span(" with "),
      span("care", ["strong", "em"]),
      span(", see "),
      span("install", ["l"]),
      span(" or ", []),
      span("old", ["strike-through"]),
    ],
  };
  expect(toTableOfContents([heading])).toEqual([
    {
      title: [
        "Run ",
        { type: "code", children: ["init"] },
        " with ",
        { type: "strong", children: [{ type: "em", children: ["care"] }] },
        ", see install or ",
        { type: "del", children: ["old"] },
      ],
      url: "#h",
      depth: 2,
    },
  ]);
});

test("`baseDir` puts the pages under a folder", async () => {
  const sanity = createSanity({ client: fakeSanity().client, docType: "docs" });
  const get = serve(createSite(sanity.source({ baseDir: "docs" })).plugins(sanityPlugin()));
  expect((await fetchContent(get, "/docs/guide")).pageData.title).toBe("Guide");
});

test("a page gives its table of contents, its search records and its Markdown", async () => {
  const { get } = siteOf();
  expect((await fetchContent(get, "/guide")).toc).toEqual([
    { title: "Overview", url: "#h-overview", depth: 2 },
    { title: "Details", url: "#h-details", depth: 3 },
  ]);
  // The text in custom types is indexed too, under its heading.
  const ctx = await get.context();
  const guide = ctx.getPages().find((page: { url: string }) => page.url === "/guide")!;
  const { contents } = (await ctx.getPageStructuredData(guide))!;
  expect(contents).toContainEqual({ heading: "h-details", content: "It is hot." });
  expect(contents).toContainEqual({ heading: "h-details", content: "const answer: number = 42;" });
  expect(await (await get("/guide.md")).text()).toBe(
    [
      "# Guide",
      "",
      "Start here",
      "",
      "## Overview",
      "",
      "Read [the install guide](/install), a draft, [**Vue**](https://vuejs.org) and `code`.",
      "",
      "- First",
      "- Second",
      "",
      "### Details",
      "",
      "```ts",
      "const answer: number = 42;",
      "```",
      "",
      "> Careful",
      ">",
      "> It is hot.",
      "",
      "![A diagram](https://cdn.sanity.io/images/abc123/production/Tb9Ew8CXIwaY6R1kjMvI0uRR-800x600.png)",
      "",
      "**npm**",
      "",
      "npm i vuesho",
      "",
      "**pnpm**",
      "",
      "pnpm add vuesho",
      "",
      "[Install](/install)",
      "",
      "Install it",
      "",
      "- src/",
      "  - theme.ts",
      "",
    ].join("\n"),
  );
});

test("a page renders with the body of the theme, its table of contents and data", async () => {
  const { get } = siteOf();
  const content = await fetchContent(get, "/guide");
  expect(content.pageData).toMatchObject({
    title: "Guide",
    description: "Start here",
    lastModified: "2026-07-02T00:00:00.000Z",
  });
  // The page data has the title, the description and what `data` returns, and not the document.
  expect(content.data).toEqual({
    title: "Guide",
    description: "Start here",
    created: "2026-07-01T00:00:00Z",
  });
  const { type, props } = content.body as { type: string; props: SanityBodyProps };
  expect(type).toBe("sanity");
  expect(props.code["code-1"]!.html).toContain('<span class="line">');
  // A mark that references a document of the site links to its page, and the Portable Text stays as Sanity gave it.
  expect(props.links).toEqual({ ref1: "/install" });
  expect(props.value).toEqual(guideBody());
});

test("the server queries the documents again after `staleTime`, and fetches the changed ones only", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { get, fake } = siteOf(fakeSanity(), 1000);
    await fetchContent(get, "/guide");
    await fetchContent(get, "/install");
    const fetched = fake.calls.doc;

    fake.docs[1] = { ...fake.docs[1], _updatedAt: "2026-08-01T00:00:00Z", title: "Installing" };
    vi.advanceTimersByTime(1500);
    expect((await fetchContent(get, "/install")).pageData.title).toBe("Installing");
    await fetchContent(get, "/guide");
    // The guide didn't change, so its document isn't fetched again.
    expect(fake.calls.doc).toBe(fetched + 1);
  } finally {
    vi.useRealTimers();
  }
});

test("`highlighter: false` sends the code blocks without highlighting them", async () => {
  const sanity = createSanity({ client: fakeSanity().client, docType: "docs", highlighter: false });
  const get = serve(createSite(sanity.source()).plugins(sanityPlugin()));
  const { props } = (await fetchContent(get, "/guide")).body as { props: SanityBodyProps };
  expect(props.code).toEqual({});
});

test("a page that didn't change links to the new URL of a document whose slug changed, without fetching its body again", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const { get, fake } = siteOf(fakeSanity(), 1000);
    const links = async () =>
      ((await fetchContent(get, "/guide")).body as { props: SanityBodyProps }).props.links;
    expect(await links()).toEqual({ ref1: "/install" });
    const fetched = fake.calls.doc;

    fake.docs[1] = {
      ...fake.docs[1],
      _updatedAt: "2026-08-01T00:00:00Z",
      slug: { _type: "slug", current: "setup" },
    };
    vi.advanceTimersByTime(1500);
    expect(await links()).toEqual({ ref1: "/setup" });
    expect(fake.calls.doc).toBe(fetched);
  } finally {
    vi.useRealTimers();
  }
});

test("a page of a language without a translation links to the pages of its language, and shares the code of its fallback", async () => {
  const sanity = createSanity({ client: fakeSanity().client, docType: "docs" });
  const site = createSite(sanity.source(), {
    i18n: defineI18n({ languages: ["en", "fr"], defaultLanguage: "en" }),
  }).plugins(sanityPlugin());
  const ctx = await serve(site).context();
  const bodyOf = async (url: string) => {
    const page = ctx.getPages().find((each) => each.url === url)!;
    return ((await ctx.getPageBody(page)) as { props: SanityBodyProps }).props;
  };
  const [en, fr] = await Promise.all([bodyOf("/en/guide"), bodyOf("/fr/guide")]);
  expect(en.links).toEqual({ ref1: "/en/install" });
  expect(fr.links).toEqual({ ref1: "/fr/install" });
  // The code is highlighted once for the document.
  expect(fr.code).toBe(en.code);
});

test("on a site with a base path, the Markdown links to the pages of the site with it", async () => {
  const sanity = createSanity({ client: fakeSanity().client, docType: "docs" });
  const site = createSite(sanity.source()).plugins(sanityPlugin(), llmsPlugin());
  const text = await (await serve(site, { base: "/docs/" })("/docs/guide.md")).text();
  expect(text).toContain(
    "Read [the install guide](/docs/install), a draft, [**Vue**](https://vuejs.org)",
  );
  // The URL of a card is a path of the site, which its link on the page has the base path for too.
  expect(text).toContain("\n[Install](/docs/install)\n");
});

test("two documents of one path, like two without a slug, fail the read of the source, naming them", async () => {
  const fake = fakeSanity();
  for (const doc of fake.docs) delete (doc as { slug?: unknown }).slug;
  await expect(siteOf(fake).get.context()).rejects.toThrow(
    'The Sanity documents "doc-guide" and "doc-install" both have the path "index.md": give one of them a `slug`, or another path in `generatePath`.',
  );
});

test("one plugin renders the documents of every dataset with the options of its own, and a reference leads to the page of its dataset", async () => {
  const staging = fakeSanity({ dataset: "staging" });
  staging.docs = staging.docs.map((doc) => ({ ...doc, title: `${String(doc.title)} (staging)` }));
  const site = createSite({
    production: createSanity({ client: fakeSanity().client, docType: "docs" }).source({
      baseDir: "production",
    }),
    staging: createSanity({ client: staging.client, docType: "docs", highlighter: false }).source({
      baseDir: "staging",
    }),
  }).plugins(sanityPlugin());
  const get = serve(site);
  const propsOf = async (url: string) =>
    ((await fetchContent(get, url)).body as { props: SanityBodyProps }).props;
  const [production, own] = [await propsOf("/production/guide"), await propsOf("/staging/guide")];
  expect((await fetchContent(get, "/staging/guide")).pageData.title).toBe("Guide (staging)");
  // The images come from the CDN of each dataset.
  expect(production.images["image-1"]!.src).toContain("/abc123/production/");
  expect(own.images["image-1"]!.src).toContain("/abc123/staging/");
  // Both datasets have the document of the install page, and a reference leads to the one of its own dataset.
  expect(production.links.ref1).toBe("/production/install");
  expect(own.links.ref1).toBe("/staging/install");
  // Each dataset highlights its code with its own highlighter.
  expect(Object.keys(production.code)).toEqual(["code-1"]);
  expect(own.code).toEqual({});
  // A static build writes the pages of both.
  const { files } = await serve(site, { static: true }).build();
  expect(files.has("/production/guide/index.html")).toBe(true);
  expect(files.has("/staging/guide/index.html")).toBe(true);
});
