import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test, vi } from "vitest";
import { createSite, type HeadTag, type Plugin } from "vuesho/config";
import { serve } from "@vuesho/testing/serve";
import { createMintlify } from "../src";
import type { MintlifyPluginOptions } from "../src/plugin";
import { MINTLIFY_DATA_ROUTE } from "../src/theme/data";

const root = fileURLToPath(new URL("./fixtures", import.meta.url));
const fixture = createMintlify({ root });

/** A site of the pages of the fixture, with a `docs.json` of the fixture, at the base path `/base/`. */
function site(options: MintlifyPluginOptions & { path?: string } = {}, plugins: Plugin[] = []) {
  const { path, ...pluginOptions } = options;
  const mintlify = createMintlify({ root, path });
  // Without `navigation.languages`, `i18n` and `languages` are `undefined`, which the site can pass all the same.
  const app = createSite(
    {
      files: [
        { type: "page", path: "index.md", data: { title: "Home" } },
        {
          type: "page",
          path: "quickstart.md",
          data: { title: "Quickstart", description: "Start." },
        },
        { type: "page", path: "hidden.md", data: { title: "Hidden" } },
      ],
    },
    { i18n: mintlify.i18n },
  )
    .plugins(mintlify.plugin(pluginOptions), ...plugins)
    .config({ site: { languages: mintlify.languages } });
  return serve(app, { base: "/base/" });
}

const get = (fetch: ReturnType<typeof site>, path: string) => fetch(`/base${path}`);
const off = {
  navigation: false,
  navbar: false,
  head: false,
  appearance: false,
  banner: false,
  footer: false,
  redirects: false,
  notFound: false,
  search: false,
  metadata: false,
};

test("the sidebar lists the navigation of docs.json, with the icons and tags of its parts", async () => {
  const fetch = site();
  const { tree } = await fetch.siteData();
  const { name, children } = tree.data as { name: string; children: Record<string, unknown>[] };
  expect(name).toBe("Full Docs");
  // The anchors of `global` lead, and the tab "Docs" holds the group "Getting Started", with the tag "NEW" after its
  // name.
  expect(children).toMatchObject([
    { type: "page", name: "Community", url: "https://discord.gg/example", external: true },
    {
      type: "folder",
      name: "Docs",
      icon: expect.stringContaining("<svg"),
      children: [
        {
          type: "folder",
          name: expect.stringContaining("NEW</span>"),
          defaultOpen: true,
          children: [{ name: "Home" }, { name: "Quickstart" }],
        },
      ],
    },
  ]);
  // A page outside the navigation exists, while the sidebar doesn't list it.
  expect((await get(fetch, "/hidden")).status).toBe(200);
});

test("the navbar has the links, the button and the logo of docs.json", async () => {
  const { layoutProps } = await site().siteData();
  expect(layoutProps.links).toEqual([
    { text: "Support", url: "mailto:hi@example.com", icon: expect.stringContaining("<svg") },
    {
      type: "icon",
      text: "GitHub",
      label: "GitHub",
      url: "https://github.com/example/repo",
      icon: expect.stringContaining("<svg"),
    },
    { type: "button", text: "Dashboard", url: "https://app.example.com" },
  ]);
  // The logo has an image per color mode, whose paths get the base path.
  expect(layoutProps.nav).toEqual({
    title: {
      html: expect.stringMatching(
        /<img src="\/base\/logo\/light.svg" alt="Full Docs" class="mintlify-light"[^>]*><img src="\/base\/logo\/dark.svg" alt="Full Docs" class="mintlify-dark"[^>]*>/,
      ),
    },
    url: "https://example.com",
  });
});

test("the head of every page has the theme, the favicon, the fonts, the meta tags and the integrations", async () => {
  const fetch = site();
  const head = async (path: string) => (await fetch.content(path))!.head ?? ([] as HeadTag[]);
  const home = await head("/");
  const style = home.find((tag) => tag.tag === "style")?.content;
  expect(style).toContain(":root{--color-fd-primary: #16A34A;");
  expect(style).toContain('body{background-image:url("/base/bg.png")');
  // The fonts of Google Fonts load from its stylesheet, with the weight of docs.json, or 400 to 700 without one.
  expect(style).toContain(
    'body{font-family:"Inter",ui-sans-serif,system-ui,sans-serif;font-weight:450;}',
  );
  expect(style).toContain(
    'h1,h2,h3,h4,h5,h6{font-family:"Playfair Display",ui-sans-serif,system-ui,sans-serif;}',
  );
  expect(home).toContainEqual({
    tag: "link",
    attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "anonymous" },
  });
  expect(home).toContainEqual({
    tag: "link",
    attrs: {
      rel: "stylesheet",
      href: "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Inter:wght@450&display=swap",
    },
  });
  expect(home).toContainEqual({
    tag: "link",
    attrs: { rel: "icon", href: "/base/favicon.png", media: "(prefers-color-scheme: light)" },
  });
  expect(home).toContainEqual({
    tag: "meta",
    attrs: { property: "og:site_name", content: "Full Docs" },
  });
  expect(home).toContainEqual({
    tag: "script",
    attrs: { async: true, src: "https://www.googletagmanager.com/gtag/js?id=G-XXXX" },
  });
  // The description of docs.json is the one of a page without its own.
  expect(home).toContainEqual({
    tag: "meta",
    attrs: { name: "description", content: "A docs site" },
  });
  expect(await head("/quickstart")).toContainEqual({
    tag: "meta",
    attrs: { name: "description", content: "Start." },
  });
});

test("a page outside the navigation is kept out of search engines, and the last update shows with `metadata.timestamp`", async () => {
  const dated: Plugin = { name: "dates", getPageLastModified: () => new Date("2026-01-01") };
  const fetch = site({}, [dated]);
  const dataOf = async (path: string) => (await fetch.content(path))!.pageData;
  expect((await dataOf("/hidden")).noindex).toBe(true);
  expect((await dataOf("/quickstart")).noindex).toBeUndefined();
  // The fixture sets `metadata.timestamp`.
  expect((await dataOf("/quickstart")).lastModified).toBeDefined();
  const hidden = site({ path: "docs-without-timestamp.json" }, [dated]);
  expect((await hidden.content("/quickstart"))!.pageData.lastModified).toBe(undefined);
});

test("`appearance` sets the color mode, and `search.prompt` the placeholder of the search in every language", async () => {
  const { colorMode, i18n, layoutProps } = await site().siteData();
  expect(colorMode).toEqual({ default: "dark", fixed: true, hotKey: false, attribute: "class" });
  // `strict` hides the switch, with the navbar feature off too.
  expect(layoutProps.colorModeSwitch).toEqual({ enabled: false });
  const { layoutProps: withoutNavbar } = await site({ features: { navbar: false } }).siteData();
  expect(withoutNavbar.colorModeSwitch).toEqual({ enabled: false });
  expect(withoutNavbar.links).toBeUndefined();
  expect(i18n?.translations).toMatchObject({
    "Search(search trigger)": "Search the docs...",
    "Search(search dialog)": "Search the docs...",
  });
});

test("`redirects` are route rules of Nitro, which a host applies before the site", () => {
  expect(fixture.plugin().nitro).toEqual({
    routeRules: { "/old/**": { redirect: { to: "/new/**", status: 307 } } },
  });
  expect(fixture.plugin({ features: { redirects: false } }).nitro).toBeUndefined();
});

test("`errors.404` gives the not found page its title and description, or sends the reader home", async () => {
  const page = (await site().content("/404"))!;
  expect(page.pageData).toMatchObject({ title: "Not found", noindex: true });
  expect(page).toMatchObject({ kind: "view", type: "mintlify.404", props: { redirect: false } });

  const home = site({ path: "docs-without-timestamp.json" });
  const missing = await get(home, "/missing");
  expect(missing.status).toBe(404);
  const content = (await home.content("/404"))!;
  expect(content).toMatchObject({ props: { redirect: true, title: "Page Not Found" } });
  expect(content.head).toContainEqual({
    tag: "meta",
    attrs: { "http-equiv": "refresh", content: "0;url=/base/" },
  });
});

test("a feature turned off leaves its part of docs.json to the site", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const fetch = site({ features: off });
  const data = await fetch.siteData();
  expect(data.layoutProps.links).toBeUndefined();
  expect(data.colorMode).toEqual({
    default: "system",
    fixed: false,
    hotKey: "d",
    storageKey: "vuesho-color-mode",
    attribute: "class",
  });
  expect(data.i18n?.translations?.["Search(search dialog)"]).toBeUndefined();
  expect((data.tree.data as { name: string }).name).not.toBe("Full Docs");
  expect((await get(fetch, MINTLIFY_DATA_ROUTE)).status).toBe(404);
  expect((await get(fetch, "/old/a")).status).toBe(404);
  const home = (await fetch.content("/"))!;
  expect(home.head?.find((tag) => tag.tag === "style")).toBeUndefined();
  expect((await fetch.content("/hidden"))!.pageData.noindex).toBeUndefined();
  warn.mockRestore();
});

test("the plugin names its theme only when docs.json has a banner, a footer or a not found page", () => {
  expect(fixture.plugin().theme).toBe("@vuesho/mintlify/theme");
  expect(
    fixture.plugin({ features: { banner: false, footer: false, notFound: false } }).theme,
  ).toBeUndefined();
});

test("the logo of each color mode has its CSS with the navbar, without the head of docs.json", async () => {
  const fetch = site({ features: { head: false } });
  const styles = ((await fetch.content("/"))!.head ?? []).filter((tag) => tag.tag === "style");
  expect(styles.map((tag) => tag.content).join("")).toContain(
    ".dark .mintlify-dark{display:block}",
  );
  expect(styles.map((tag) => tag.content).join("")).not.toContain("--color-fd-primary");
});

test("the banner and the footer of each language are in the data route, with the colors of the banner", async () => {
  const data = await (await get(site(), MINTLIFY_DATA_ROUTE)).json();
  expect(data).toEqual({
    en: {
      banner: {
        content:
          "Check the [changelog](https://example.com/changelog) or the [quickstart](/quickstart)",
        dismissible: true,
        colors: {
          light: { background: "#16A34A", text: "#ffffff" },
          dark: { background: "#16A34A", text: "#ffffff" },
        },
      },
      footer: expect.objectContaining({
        socials: expect.objectContaining({ x: "https://x.com/example" }),
      }),
    },
  });
  // With only the not found page, the theme loads and its data route has no part.
  const plain = await (
    await get(site({ path: "docs-without-timestamp.json" }), MINTLIFY_DATA_ROUTE)
  ).json();
  expect(plain).toEqual({ en: {} });
});

test("a redirect that a route rule can't express runs on the server, under the base path", async () => {
  const project = mkdtempSync(path.join(os.tmpdir(), "vuesho-mintlify-"));
  onTestFinished(() => rmSync(project, { recursive: true, force: true }));
  const redirects = [
    { source: "/guides/:slug/edit", destination: "/docs/:slug" },
    { source: "/drafts/:slug/view", destination: "/preview/:slug", permanent: false },
    { source: "/out/:slug/go", destination: "https://example.com/:slug" },
    { source: "/café/:slug/menu", destination: "/food/:slug" },
    { source: "/100%/:slug", destination: "/hundred/:slug" },
  ];
  const docs = {
    name: "R",
    colors: { primary: "#000000" },
    navigation: { pages: ["index"] },
    redirects,
  };
  writeFileSync(path.join(project, "docs.json"), JSON.stringify(docs));
  const app = createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] });
  const fetch = serve(app.plugins(createMintlify({ root: project }).plugin()), { base: "/base/" });
  const permanent = await fetch("/base/guides/setup/edit");
  expect(permanent.status).toBe(308);
  expect(permanent.headers.get("location")).toBe("/base/docs/setup");
  const temporary = await fetch("/base/drafts/a/view");
  expect(temporary.status).toBe(307);
  expect(temporary.headers.get("location")).toBe("/base/preview/a");
  expect((await fetch("/base/out/a/go")).headers.get("location")).toBe("https://example.com/a");
  // A pattern matches the path as written, which the URL of a request encodes.
  const cafe = await fetch("/base/caf%C3%A9/tea/menu");
  expect(cafe.headers.get("location")).toBe("/base/food/tea");
  // A path with a malformed escape, like a bare `%`, names no page of the site, so no middleware sees it.
  expect((await fetch("/base/100%/a")).status).toBe(404);
  // A path outside the base path isn't a path of the site.
  expect((await fetch("/guides/setup/edit")).status).not.toBe(308);
});
