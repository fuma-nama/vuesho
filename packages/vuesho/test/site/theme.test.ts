import { expect, test } from "vitest";
import { defineComponent, h } from "vue";
import { resolveColorMode, type ColorModeOptions } from "../../src/site/color-mode";
import { createColorModeScript } from "../../src/server/color-mode";
import { renderHtmlDocument } from "../../src/server/document";
import { getSiteContext } from "../../src/site/context";
import { type HeadTag } from "../../src/site/head";
import type { Plugin } from "../../src/site/plugin";
import { createSite, type Site } from "../../src/site/site";
import { recommendedPreset } from "../../src/plugins/preset";
import { toSiteDataPath, toPageDataPath, type SiteData } from "../../src/pages/app-data";
import type { PageContent } from "../../src/site/types";
import type { LayoutProps } from "../../src/site/plugin";
import { baseTheme } from "../../src/theme";
import Docs from "../../src/theme/layouts/Docs";
import {
  listBuiltPlugins,
  createClientBuild,
  serve,
  createFetchHandler,
} from "@vuesho/testing/serve";
import { collection, customPages, noteFiles, serveWithTheme, theme } from "../sites";

/** The inline script of the color mode, as the head of a page has it. */
const scriptOf = (options: ColorModeOptions) =>
  /<script[^>]*>[^<]*<\/script>/.exec(
    renderHtmlDocument([createColorModeScript(resolveColorMode(options))], ""),
  )![0];

test("the head of the theme is in the head of every page, under the tags of the site, with its URLs as written", async () => {
  const site = createSite(collection.toSource()).config({
    head: (env) =>
      env.path === "/guide/install"
        ? [{ tag: "meta", attrs: { name: "theme-color", content: "red" } }]
        : [],
  });
  const handler = createFetchHandler({
    site,
    base: "/docs/",
    assets: createClientBuild(),
    // The theme runs in Vite, where a URL has the base path, like an imported file's URL, or a file of `public/` with
    // `import.meta.env.BASE_URL`.
    head: [
      { tag: "meta", attrs: { name: "theme-color", content: "blue" } },
      { tag: "script", attrs: { src: "/docs/analytics.js" } },
      {
        tag: "link",
        attrs: { rel: "preload", href: "/docs/assets/font-a1b2.woff2", as: "font" },
      },
    ],
    bodies: {},
    builtPlugins: await listBuiltPlugins(site),
  });
  const headOf = async (url: string) => {
    const response = await handler(new Request(`http://localhost/docs${toPageDataPath(url)}`));
    return ((await response.json()) as PageContent).head ?? [];
  };
  const themeColor = (head: HeadTag[]) =>
    head.find((tag) => tag.attrs?.name === "theme-color")?.attrs?.content;

  const home = await headOf("/");
  expect(home).toContainEqual({ tag: "script", attrs: { src: "/docs/analytics.js" } });
  expect(home).toContainEqual({
    tag: "link",
    attrs: { rel: "preload", href: "/docs/assets/font-a1b2.woff2", as: "font" },
  });
  expect(themeColor(home)).toBe("blue");
  expect(themeColor(await headOf("/guide/install"))).toBe("red");
  expect(themeColor(await headOf("/"))).toBe("blue");
  const html = await (await handler(new Request("http://localhost/docs/"))).text();
  expect(html.match(/<script src="\/docs\/analytics\.js">/g)).toHaveLength(1);
  expect(html).toContain('<meta name="theme-color" content="blue">');
});

test("the search plugin gives the root its options in `rootProps`, with the props of its dialog in `options`", async () => {
  const site = (search: Parameters<typeof recommendedPreset>[0]) =>
    serveWithTheme(createSite(collection.toSource()).plugins(recommendedPreset(search)));
  const withOptions = site({
    search: {
      links: [["Home", "/"]],
      hotKey: [{ key: "/", display: "/" }],
      delayMs: 50,
    },
  });
  const data: SiteData = await (await withOptions(toSiteDataPath("en"))).json();
  expect(data.rootProps).toEqual({
    search: {
      links: [["Home", "/"]],
      hotKey: [{ key: "/", display: "/" }],
      options: { type: "static", delayMs: 50 },
    },
  });
  expect(data.layoutProps).not.toHaveProperty("search");

  const none = serve(
    createSite(collection.toSource()).plugins(recommendedPreset({ search: false })),
    {
      assets: createClientBuild(),
      theme,
      pages: customPages,
    },
  );
  expect((await none("/_vuesho/search/en.json")).status).toBe(404);
  expect(((await (await none(toSiteDataPath("en"))).json()) as SiteData).rootProps).toEqual({});
});

test("the plugins give `rootProps`, where a later plugin's field wins", async () => {
  const site = (...plugins: Plugin[]) =>
    serve(createSite(collection.toSource()).plugins(plugins), {
      theme,
    });
  const links = (name: string): Plugin => ({
    name,
    rootProps: () => ({ search: { links: [[name, "/"]] } }),
  });
  const keys: Plugin = {
    name: "keys",
    rootProps: ({ lang }) => ({ search: { hotKey: [{ key: "/", display: lang }] } }),
  };
  const data: SiteData = await (
    await site(links("a"), keys, links("b"))(toSiteDataPath("en"))
  ).json();
  expect(data.rootProps).toEqual({
    search: { links: [["b", "/"]], hotKey: [{ key: "/", display: "en" }] },
  });
});

test("the plugins give `layoutProps`, where lists concatenate, a later plugin's value wins, and the site's own value wins over the plugins", async () => {
  const props = (name: string, title?: string): Plugin => ({
    name,
    layoutProps: () => ({ nav: { title }, links: [{ text: name, url: `/${name}` }] }),
  });
  const site = (layoutProps: LayoutProps, ...plugins: Plugin[]) =>
    serve(
      createSite(collection.toSource())
        .plugins(plugins)
        .config({ site: { name: "Docs" }, ui: { layoutProps } }),
      { theme },
    );
  const get = site({ links: [{ text: "Home", url: "/" }] }, props("a", "A"), props("b"));
  const data: SiteData = await (await get(toSiteDataPath("en"))).json();
  // `core:site` gives the title of the navbar too, and the plugins apply over it.
  expect(data.layoutProps.nav).toEqual({ title: "A", url: "/" });
  expect(data.layoutProps.links?.map((link) => link.text)).toEqual(["Home", "a", "b"]);
  const later: SiteData = await (
    await site({}, props("a", "A"), props("b", "B"))(toSiteDataPath("en"))
  ).json();
  expect(later.layoutProps.nav).toEqual({ title: "B", url: "/" });
  const own = site({ nav: { title: "Own" } }, props("a", "A"), props("b", "B"));
  const settled: SiteData = await (await own(toSiteDataPath("en"))).json();
  expect(settled.layoutProps.nav).toEqual({ title: "Own", url: "/" });
});

test("the site's own links lead the navbar, before those of the built-ins and of the plugins in their order", async () => {
  const props = (name: string): Plugin => ({
    name,
    layoutProps: () => ({ links: [{ text: name, url: `/${name}` }] }),
  });
  const get = serve(
    createSite(collection.toSource())
      .plugins(props("a"), props("b"))
      .config({
        // `core:site` links the repository on a host other than GitHub.
        site: { git: { user: "acme", repo: "docs", provider: "gitlab" } },
        ui: { layoutProps: { links: [{ text: "Home", url: "/" }] } },
      }),
    { theme },
  );
  const data: SiteData = await (await get(toSiteDataPath("en"))).json();
  expect(data.layoutProps.links?.map((link) => link.text)).toEqual(["Home", "GitLab", "a", "b"]);
});

test("a theme with a dialog and no search plugin renders the root without the options of a dialog", async () => {
  const Dialog = defineComponent(() => () => h("dialog", "search"));
  const Page = defineComponent({
    props: { page: { type: Object, required: true } },
    setup: () => () => h("main", "page"),
  });
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  }).plugins(recommendedPreset({ search: false }));
  const get = serve(site, {
    app: {
      theme: { extends: baseTheme, layouts: { default: Page }, slots: { "search-dialog": Dialog } },
    },
  });
  const response = await get("/");
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain("<main>page</main>");
  // The dialog renders once the reader opens it.
  expect(html).not.toContain("<dialog>");
});

test("a server whose plugins differ from those the app was built with fails when the site starts", async () => {
  const start = async (site: Site, plugins?: readonly { plugin: string; module?: string }[]) =>
    createFetchHandler({
      site,
      assets: createClientBuild(),
      bodies: {},
      builtPlugins: plugins ?? (await listBuiltPlugins(site)),
    })(new Request("http://localhost/"));
  const content = createSite({ notes: { files: noteFiles() } });
  const notes = content.plugins(recommendedPreset());
  expect((await start(notes)).status).toBe(200);

  // The server's plugins, with their themes, are those the app was built with.
  const withTheme = content.plugins(
    { name: "feedback", theme: "acme-feedback/theme" },
    recommendedPreset(),
  );
  const withoutTheme = content.plugins({ name: "feedback" }, recommendedPreset());
  await expect(start(withTheme, await listBuiltPlugins(notes))).rejects.toThrow(
    /^\[Vuesho\] The server has the plugins "feedback" \(theme "acme-feedback\/theme"\), "code-tabs", .*, and the app was built with "code-tabs", .*: the build reads the plugins of `vuesho.config`, like their themes, so create the plugins from values the build has too, and build again\.$/,
  );
  await expect(start(notes, await listBuiltPlugins(withTheme))).rejects.toThrow(
    'and the app was built with "feedback" (theme "acme-feedback/theme"), "code-tabs"',
  );
  await expect(start(withoutTheme, await listBuiltPlugins(notes))).rejects.toThrow(
    'The server has the plugins "feedback", "code-tabs"',
  );
  await expect(start(withoutTheme, await listBuiltPlugins(withTheme))).rejects.toThrow(
    'The server has the plugins "feedback", "code-tabs"',
  );
  expect((await start(withTheme)).status).toBe(200);
  await expect(start(notes, [])).rejects.toThrow("and the app was built with none");

  // The fields of the page data and of the frontmatter that the build reads of a plugin are the server's too.
  const field = {
    "~standard": { version: 1, vendor: "test", validate: (value: unknown) => ({ value }) },
  } as const;
  const withFields = content.plugins({
    name: "acme",
    pageData: ["readingTime"],
    frontmatter: { author: field },
  });
  await expect(
    start(content.plugins({ name: "acme" }), await listBuiltPlugins(withFields)),
  ).rejects.toThrow(
    'and the app was built with "acme" (page data "readingTime"; frontmatter "author")',
  );
  await expect(
    start(
      content.plugins({ name: "acme", pageData: ["readingTime"], frontmatter: { date: field } }),
      await listBuiltPlugins(withFields),
    ),
  ).rejects.toThrow(
    'The server has the plugins "acme" (page data "readingTime"; frontmatter "date")',
  );
  expect((await start(withFields)).status).toBe(200);
});

test("a plugin created from the site gets its sources, once per start of the site, and is checked as the others", async () => {
  let created = 0;
  const site = createSite({ notes: { files: noteFiles() } }).plugins((site) => {
    created++;
    return { name: "acme", theme: site.getSources().has("notes") ? "acme/notes" : "acme/none" };
  }, recommendedPreset());
  // The test harness reads the plugins with the sources of the site, as the build does.
  const built = await listBuiltPlugins(site);
  expect(built[0]).toEqual({ plugin: "acme", module: "acme/notes" });
  created = 0;

  const handler = createFetchHandler({
    site,
    assets: createClientBuild(),
    bodies: {},
    builtPlugins: built,
  });
  expect((await handler(new Request("http://localhost/"))).status).toBe(200);
  expect((await handler(new Request("http://localhost/first"))).status).toBe(200);
  expect(created).toBe(1);
});

test("an icon of the layout props, HTML in the browser, renders as a component in the app", async () => {
  const Icon = defineComponent(() => () => h("svg", { "data-icon": "" }));
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  }).config({
    ui: {
      layoutProps: {
        links: [
          { text: "Docs", url: "/docs", icon: Icon },
          { text: "Emoji", url: "/emoji", icon: "<b>" },
        ],
      },
    },
  });
  const get = serve(site, {
    app: { theme: { extends: baseTheme, layouts: { default: Docs as never } } },
  });
  const html = await (await get("/")).text();
  // The links of the sidebar, each with its icon then its text, without the comments of Vue's fragments.
  const links = html.replace(/<!--[^>]*-->/g, "").matchAll(/href="(\/docs|\/emoji)">(.*?)<\/a>/g);
  expect([...links].map(([, url, content]) => [url, content])).toEqual([
    ["/docs", "<span><svg data-icon></svg></span>Docs"],
    ["/emoji", "<span>&lt;b&gt;</span>Emoji"],
  ]);
});

test("the color mode of the site is in its data and its root props with its defaults, and its script in the head of every page", async () => {
  const of = async (colorMode?: ColorModeOptions) => {
    const site = serveWithTheme(createSite(collection.toSource()).config({ ui: { colorMode } }));
    const data = ((await (await site(toSiteDataPath("en"))).json()) as SiteData).colorMode;
    expect((await getSiteContext().getRootProps({ lang: "en" })).colorMode).toEqual(data);
    return data;
  };
  expect(await of()).toEqual({
    default: "system",
    fixed: false,
    hotKey: "d",
    storageKey: "vuesho-color-mode",
    attribute: "class",
  });
  expect(await of({ fixed: true })).toEqual({
    default: "system",
    fixed: true,
    hotKey: false,
    attribute: "class",
  });
  expect(await of({ default: "dark", hotKey: "t", attribute: "data-theme" })).toEqual({
    default: "dark",
    fixed: false,
    hotKey: "t",
    storageKey: "vuesho-color-mode",
    attribute: "data-theme",
  });
  expect(await of({ hotKey: false })).toEqual({
    default: "system",
    fixed: false,
    hotKey: false,
    storageKey: "vuesho-color-mode",
    attribute: "class",
  });
  const page = serveWithTheme(
    createSite(collection.toSource()).config({
      ui: { colorMode: { default: "dark", fixed: true } },
    }),
  );
  const script = scriptOf({ default: "dark", fixed: true });
  for (const path of ["/", "/missing"]) {
    const head = /<head>([\s\S]*)<\/head>/.exec(await (await page(path)).text())![1]!;
    expect(head, path).toContain(script);
  }
});

test("`colorMode` of the page data fixes the color mode of that page", async () => {
  const site = serveWithTheme(
    createSite(collection.toSource()).plugins({
      name: "dark-home",
      transformPage: (_data, { path }) => (path === "/" ? { colorMode: "dark" } : undefined),
    }),
  );
  const head = async (path: string) =>
    /<head>([\s\S]*)<\/head>/.exec(await (await site(path)).text())![1]!;
  expect(await head("/")).toContain(scriptOf({ default: "dark", fixed: true }));
  expect(await head("/guide/install")).toContain(scriptOf({ default: "system" }));
});

test("a plugin gives the color mode in `rootProps`, under `ui.colorMode` of the config", async () => {
  const mode = (name: string, colorMode: ColorModeOptions): Plugin => ({
    name,
    rootProps: () => ({ colorMode }),
  });
  const site = (plugins: Plugin[], colorMode?: ColorModeOptions) =>
    serve(createSite(collection.toSource()).plugins(plugins).config({ ui: { colorMode } }), {
      theme,
    });
  const dataOf = async (get: ReturnType<typeof site>) =>
    (await (await get(toSiteDataPath("en"))).json()) as SiteData;

  const dark = site([mode("dark", { default: "dark", fixed: true })]);
  const data = await dataOf(dark);
  expect(data.colorMode).toEqual({
    default: "dark",
    fixed: true,
    hotKey: false,
    attribute: "class",
  });
  // The color mode has a place of its own in the data of the site.
  expect(data.rootProps).toEqual({});
  const head = /<head>([\s\S]*)<\/head>/.exec(await (await dark("/")).text())![1]!;
  expect(head).toContain(scriptOf({ default: "dark", fixed: true }));

  // The config wins key by key over the plugins.
  const light = site([mode("a", { default: "dark" }), mode("b", { default: "dark" })], {
    default: "light",
  });
  expect((await dataOf(light)).colorMode).toEqual({
    default: "light",
    fixed: false,
    hotKey: "d",
    storageKey: "vuesho-color-mode",
    attribute: "class",
  });
  // A later plugin wins.
  const later = site([mode("a", { default: "dark" }), mode("b", { default: "light" })]);
  expect((await dataOf(later)).colorMode).toMatchObject({ default: "light" });
});
