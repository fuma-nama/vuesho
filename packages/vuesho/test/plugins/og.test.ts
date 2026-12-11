import { expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import { resolveTheme } from "../../src/app/theme";
import { toPageDataPath } from "../../src/pages/app-data";
import { getSiteContext } from "../../src/site/context";
import { defineI18n } from "../../src/i18n/index";
import type { AppShape, CustomPageOptions, Plugin } from "../../src/site/plugin";
import { createSite, type Site } from "../../src/site/site";
import type { PageContent, SourceFile } from "../../src/site/types";
import { ogImagePlugin, type OGImageOptions, type OGImageProps } from "../../src/plugins/og-image";
import type { CustomPageInput } from "../../src/routes/routes";
import ogTheme from "../../src/theme/og/index";
import { serve, type ServeOptions } from "@vuesho/testing/serve";
import { contextOf } from "../sites";

const page = (path: string, title: string): SourceFile => ({
  type: "page",
  path,
  data: { title },
});

const Card = defineComponent({
  props: { title: { type: String, required: true }, lang: String },
  setup: (props) => () => h("div", { lang: props.lang }, [h("p", props.title)]),
});

async function contextWith(bodies: Record<string, unknown>) {
  const get = serve(createSite({ files: [page("index.md", "Home")] }), {
    theme: { bodies: bodies as never },
  });
  expect((await get("/")).status).toBe(200);
  return getSiteContext();
}

test("`getBodyHtml()` renders a component of `bodies` of the theme alone, lazy or not, with its props", async () => {
  const ctx = await contextWith({ card: Card, lazy: async () => ({ default: Card }) });
  expect(await ctx.getBodyHtml({ type: "card", props: { title: "A <b>", lang: "ja" } })).toBe(
    '<div lang="ja"><p>A &lt;b&gt;</p></div>',
  );
  expect(await ctx.getBodyHtml({ type: "lazy", props: { title: "B" } })).toBe(
    "<div><p>B</p></div>",
  );
  await expect(ctx.getBodyHtml({ type: "other", props: {} })).rejects.toThrow(
    '[Vuesho] The body "other" has no component in `bodies` of the theme: list the plugin whose theme gives it, or give a component in `bodies` of the theme of the site.',
  );
  const Broken = defineComponent(() => {
    throw new Error("broken");
  });
  const broken = await contextWith({ card: Broken });
  await expect(broken.getBodyHtml({ type: "card", props: {} })).rejects.toThrow("broken");
});

test("`getBodyHtml()` gives the props as JSON, as the body of a page receives them in the browser", async () => {
  const Dated = defineComponent({
    props: { date: { type: String, required: true }, title: { type: String, required: true } },
    setup: (props) => () => h("p", [props.title, " ", props.date]),
  });
  const ctx = await contextWith({ dated: Dated });
  const date = new Date("2026-01-02T00:00:00.000Z");
  expect(
    await ctx.getBodyHtml({
      type: "dated",
      props: { date, title: defineComponent(() => () => "T") },
    }),
  ).toBe("<p>T 2026-01-02T00:00:00.000Z</p>");
  await expect(ctx.getBodyHtml({ type: "dated", props: { date: 1n } })).rejects.toThrow(
    '[Vuesho] The body "dated" has `props.date`, the BigInt 1, which the browser can\'t receive',
  );
});

const ja = defineI18n({
  languages: ["en", "ja"],
  defaultLanguage: "en",
  hideLocale: "default-locale",
});
const files = [
  page("index.md", "Home"),
  page("index.ja.md", "ホーム"),
  page("docs/x.md", "X"),
  page("docs/x.ja.md", "エックス"),
  page("docs/only-en.md", "Only English"),
  page("docs/hidden.md", "Hidden"),
];
const filter = ({ path }: { path: string }) => !path.endsWith("/hidden");

const rendered: OGImageProps[] = [];
const SiteTemplate = defineComponent({
  props: {
    title: String,
    description: String,
    page: { type: Object, required: true },
    site: { type: Object, required: true },
  },
  setup(props) {
    rendered.push(props as OGImageProps);
    return () =>
      h("div", { tw: "flex w-full h-full bg-black text-white" }, props.page.pageData.title);
  },
});

const themeOf = (own?: object) => ({
  layouts: { default: {} },
  bodies: resolveTheme(own ? { bodies: { "og-image": own as never } } : {}, [
    { plugin: "og-image", module: "vuesho/theme/og", theme: ogTheme },
  ]).bodies,
});

const custom = (path: string, options?: CustomPageOptions): CustomPageInput => ({
  file: `src/pages${path}.vue`,
  path,
  options: () => options,
});

function serveImages(
  content: Parameters<typeof createSite>[0],
  {
    i18n,
    baseUrl = "https://example.com",
    plugins = [],
    images,
    ...options
  }: ServeOptions & {
    i18n?: typeof ja;
    baseUrl?: string;
    plugins?: Plugin[];
    images?: OGImageOptions;
  } = {},
) {
  const app = createSite(content, { i18n })
    .plugins(ogImagePlugin({ filter, options: { fonts: [] }, ...images }), ...plugins)
    .config({ site: { name: "Docs", baseUrl } });
  return serve(app as Site, { theme: themeOf(), ...options });
}

const isPng = (bytes: Uint8Array) =>
  bytes[0] === 0x89 && new TextDecoder().decode(bytes.subarray(1, 4)) === "PNG";

async function imageAt(get: (path: string) => Promise<Response>, path: string) {
  const response = await get(path);
  expect(response.status, path).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("image/png");
  expect(isPng(new Uint8Array(await response.clone().arrayBuffer()))).toBe(true);
  return response;
}

async function ogImageOf(get: (path: string) => Promise<Response>, path: string) {
  const content = (await (await get(toPageDataPath(path))).json()) as PageContent;
  return content.head?.find((tag) => tag.attrs?.property === "og:image")?.attrs?.content;
}

test("a static output has the image of each page, and none for a fallback, not found or filtered page", async () => {
  const get = serveImages({ files }, { i18n: ja, static: true });
  const built = await get.build();
  const images = [...built.files.keys()].filter((file) => file.endsWith(".png")).sort();
  expect(images).toEqual([
    "/docs/only-en.png",
    "/docs/x.png",
    "/index.png",
    "/ja.png",
    "/ja/docs/x.png",
  ]);
  for (const file of images) expect(isPng(built.files.get(file) as Uint8Array), file).toBe(true);
  expect(await ogImageOf(get, "/")).toBe("https://example.com/index.png");
  expect(await ogImageOf(get, "/ja")).toBe("https://example.com/ja.png");
  expect(await ogImageOf(get, "/ja/docs/x")).toBe("https://example.com/ja/docs/x.png");
  expect(await ogImageOf(get, "/ja/docs/only-en")).toBe("https://example.com/docs/only-en.png");
  expect(await ogImageOf(get, "/docs/hidden")).toBeUndefined();
  const data = (await (await get(toPageDataPath("/docs/x"))).json()) as PageContent;
  expect(data.head).toEqual(
    expect.arrayContaining([
      { tag: "meta", attrs: { property: "og:image:width", content: "1200" } },
      { tag: "meta", attrs: { property: "og:image:height", content: "630" } },
      { tag: "meta", attrs: { property: "og:image:alt", content: "X" } },
      { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
    ]),
  );
});

test("a server answers the image of a page only, and the image of a page rendered on demand has its `Cache-Control`", async () => {
  const pages: string[] = [];
  const guard: Plugin = {
    name: "guard",
    middleware: { handle: (_, next, { page }) => (pages.push(page), next()) },
  };
  const get = serveImages({ files: () => files, staleTime: 5000 }, { i18n: ja, plugins: [guard] });
  const response = await imageAt(get, "/docs/x.png");
  expect(response.headers.get("Cache-Control")).toBe("public, s-maxage=5");
  expect(pages).toEqual(["/docs/x"]);
  await imageAt(get, "/ja/docs/x.png");
  await imageAt(get, "/ja.png");
  expect((await get("/missing.png")).status).toBe(404);
  expect((await get("/docs/hidden.png")).status).toBe(404);
  expect((await get("/ja/docs/only-en.png")).status).toBe(404);
  expect([...(await get.build()).files.keys()].filter((file) => file.endsWith(".png"))).toEqual([]);
});

test("a static source has a file of each image, and a dynamic one an image on demand at the same form of URL", async () => {
  const get = serveImages({
    docs: { files: [page("docs/a.md", "A")] },
    live: { files: () => [page("live/b.md", "B")] },
  });
  const built = await get.build();
  expect([...built.files.keys()].filter((file) => file.endsWith(".png"))).toEqual(["/docs/a.png"]);
  expect(await ogImageOf(get, "/live/b")).toBe("https://example.com/live/b.png");
  await imageAt(get, "/live/b.png");
  await imageAt(get, "/docs/a.png");
});

test("the image of a page has the base path in its head, not in the files of the build", async () => {
  const get = serveImages({ files: files.slice(0, 1) }, { base: "/docs/" });
  const built = await get.build();
  expect([...built.files.keys()].filter((file) => file.endsWith(".png"))).toEqual(["/index.png"]);
  const content = (await (await get(`/docs${toPageDataPath("/")}`)).json()) as PageContent;
  expect(content.head).toContainEqual({
    tag: "meta",
    attrs: { property: "og:image", content: "https://example.com/docs/index.png" },
  });
  await imageAt(get, "/docs/index.png");
});

test("a custom page has the default image, renders on demand with its route, and a page left out has the tags of the site", async () => {
  const banner: Plugin = {
    name: "site:banner",
    head: ({ path }) =>
      path === "/pricing"
        ? [
            {
              tag: "meta",
              attrs: { property: "og:image", content: "https://example.com/banner.png" },
            },
          ]
        : undefined,
  };
  const get = serveImages(
    { files: files.slice(0, 1) },
    {
      images: { filter: ({ path }) => path !== "/pricing" },
      plugins: [banner],
      pages: [
        custom("/about", { data: { title: "About" } }),
        custom("/pricing", { data: { title: "Pricing" } }),
        custom("/live/[id]", {
          render: "dynamic",
          data: ({ params }) => ({ title: `Live ${params.id}` }),
        }),
      ],
    },
  );
  const built = await get.build();
  expect([...built.files.keys()].filter((file) => file.endsWith(".png")).sort()).toEqual([
    "/about.png",
    "/index.png",
  ]);
  expect(await ogImageOf(get, "/pricing")).toBe("https://example.com/banner.png");
  expect((await get("/pricing.png")).status).toBe(404);
  expect(await ogImageOf(get, "/live/42")).toBe("https://example.com/live/42.png");
  await imageAt(get, "/live/42.png");
});

test("the template of the site wins over the plugin's, and receives the page and the site in its language", async () => {
  rendered.length = 0;
  const get = serveImages({ files }, { i18n: ja, theme: themeOf(SiteTemplate) });
  await imageAt(get, "/ja/docs/x.png");
  expect(rendered).toHaveLength(1);
  expect(rendered[0]!.page.url).toBe("/ja/docs/x");
  expect(rendered[0]!.title).toBe("エックス");
  expect(rendered[0]!.page.pageData.title).toBe("エックス");
  expect(rendered[0]!.site).toEqual({
    name: "Docs",
    description: undefined,
    lang: "ja",
    dir: "ltr",
  });
});

test("the build warns without `site.baseUrl`, the head then naming no image", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const app = createSite({ files: files.slice(0, 1) })
    .plugins(ogImagePlugin())
    .config({ site: { name: "Docs" } });
  const get = serve(app as Site, { theme: themeOf() });
  await get.build();
  expect(warn).toHaveBeenCalledWith(
    '[Vuesho] The pages have no Open Graph image in their head: a card reads full URLs only, so it needs `site.baseUrl`, the origin of the deployed site, like "https://docs.example.com".',
  );
  expect(await ogImageOf(get, "/")).toBeUndefined();
  warn.mockRestore();
});

test("`ogImage` of the frontmatter takes only texts, and a page with another value fails, naming the field", async () => {
  const own = {
    type: "page",
    path: "own.md",
    data: { title: "Own", ogImage: "/banner.png" },
  } as SourceFile;
  const get = serveImages({ files: [page("index.md", "Home"), own] });
  await expect(get.build()).rejects.toThrow(
    "own.md doesn't match the frontmatter fields of the plugins:\n  - ogImage: expected an object of the strings `title` and `description`",
  );
});

test("an image in Japanese draws with Noto Sans JP from Google Fonts without `fonts`, and a failed download names the fix", async () => {
  const requests: string[] = [];
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    requests.push(String(input));
    return new Response(null, { status: 503 });
  });
  const get = serveImages({ files }, { i18n: ja, images: { options: {} } });
  await imageAt(get, "/docs/x.png");
  expect(requests).toEqual([]);

  await expect(get("/ja/docs/x.png")).rejects.toThrow(
    'The Open Graph images in "ja" need the font "Noto Sans JP", which failed to download from Google Fonts',
  );
  expect(requests[0]).toContain("family=Noto+Sans+JP");
  fetch.mockRestore();
});

test('`format: "webp"` draws WebP images, at `<page>.webp`', async () => {
  const app = createSite({ files: files.slice(0, 1) })
    .plugins(ogImagePlugin({ format: "webp" }))
    .config({ site: { name: "Docs", baseUrl: "https://example.com" } });
  const get = serve(app as Site, { theme: themeOf() });
  expect(
    [...(await get.build()).files.keys()].filter((file) => /\.(png|webp)$/.test(file)),
  ).toEqual(["/index.webp"]);
  expect(await ogImageOf(get, "/")).toBe("https://example.com/index.webp");
  const response = await get("/index.webp");
  expect(response.headers.get("Content-Type")).toBe("image/webp");
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("RIFF");
  expect(new TextDecoder().decode(bytes.subarray(8, 12))).toBe("WEBP");
});

test("`ogImage` gives the texts the plugin draws, from the frontmatter or a plugin of the site", async () => {
  const texts = { title: "Install Acme", description: "In a minute" };
  const own: SourceFile<{ pageData: { title: string; ogImage: typeof texts }; metaData: {} }> = {
    type: "page",
    path: "install.md",
    data: { title: "Install", ogImage: texts },
  };
  const reference: Plugin<AppShape, { pageData: { ogImage?: { title?: string } } }> = {
    name: "site:og",
    transformPage(data, { page }) {
      if (page?.path.startsWith("reference/")) return { ogImage: { title: `API: ${data.title}` } };
    },
  };
  const get = serveImages(
    { files: [page("index.md", "Home"), own as SourceFile, page("reference/client.md", "Client")] },
    { plugins: [reference], theme: themeOf(SiteTemplate) },
  );
  type Content = PageContent & { pageData: { ogImage?: object } };
  const ofPage = async (path: string) =>
    (await (await get(toPageDataPath(path))).json()) as Content;
  const alt = (content: PageContent) =>
    content.head?.find((tag) => tag.attrs?.property === "og:image:alt")?.attrs?.content;

  const install = await ofPage("/install");
  expect(install.pageData.ogImage).toEqual(texts);
  expect(await ogImageOf(get, "/install")).toBe("https://example.com/install.png");
  expect(alt(install)).toBe("Install Acme");
  rendered.length = 0;
  await imageAt(get, "/install.png");
  expect(rendered[0]).toMatchObject({ title: "Install Acme", description: "In a minute" });

  const client = await ofPage("/reference/client");
  expect(client.pageData.ogImage).toEqual({ title: "API: Client" });
  expect(await ogImageOf(get, "/reference/client")).toBe(
    "https://example.com/reference/client.png",
  );
  expect(alt(client)).toBe("API: Client");
  rendered.length = 0;
  await imageAt(get, "/reference/client.png");
  expect(rendered[0]!.title).toBe("API: Client");
});

test("`getPageEnv()` finds the page at a URL as the server does, with its page data", async () => {
  const app = createSite({ files: [page("index.md", "Home")] });
  const ctx = await contextOf(app, {
    pages: [
      custom("/about", { data: { title: "About" } }),
      custom("/live/[id]", {
        render: "dynamic",
        data: ({ params, request }) => ({
          title: `Live ${params.id} ${request ? "on demand" : ""}`,
        }),
        props: ({ params }) => (params.id === "0" ? undefined : {}),
      }),
    ],
  });
  const home = await ctx.getPageEnv("/");
  expect([home?.page?.url, home?.path, home?.lang, home?.pageData.title]).toEqual([
    "/",
    "/",
    "en",
    "Home",
  ]);
  const about = await ctx.getPageEnv("/about");
  expect([about?.route?.path, about?.pageData.title]).toEqual(["/about", "About"]);
  const live = await ctx.getPageEnv("/live/42", new Request("http://localhost/live/42"));
  expect(live?.pageData.title).toBe("Live 42 on demand");
  expect(await ctx.getPageEnv("/live/0")).toBeUndefined();
  expect(await ctx.getPageEnv("/missing")).toBeUndefined();
});
