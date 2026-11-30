import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, expectTypeOf, test } from "vitest";
import { defineComponent, h, shallowRef, type Component, type PropType, type Ref } from "vue";
import {
  definePage,
  useColorMode,
  useDataRoute,
  usePage,
  usePageTree,
  useRoute,
  useRouter,
  useSite,
  addBasePath,
  type PageData,
  type PageOf,
  type Route,
} from "vuesho/client";
import type * as PageTree from "vuesho/page-tree";
import type { ColorModePreference } from "../../src/site/color-mode";
import type { CustomPage, SitePageType, ViewPage } from "../../src/site/site";
import * as client from "vuesho/client";
import {
  createSite,
  recommendedPreset,
  type AppShape,
  type Context,
  type Plugin,
  type SiteContext,
  type MetaData,
  type SiteLang,
  type Source,
  type Renderable,
} from "vuesho/config";
import type { PageRouteEnv } from "../../src/site/plugin";
import type { LoaderOptions } from "../../src/site/types";
import type { BuiltInLayoutSlots } from "../../src/app/theme";
import { defineCollections, defineDocs } from "vuesho/content";
import type { DefaultPageData } from "../../src/content/schema";
import { defineI18n } from "vuesho/i18n";
import MarkdownIt, { type StateCore, type Token } from "markdown-it";
import { createHighlights } from "fumadocs-core/highlight/highlights";
import {
  blockId,
  numberInToc,
  getStructuredData,
  createVueElement,
  type MarkdownOptions,
} from "vuesho/markdown";
import { findProjection, flattenTree, visit } from "vuesho/page-tree";
import { metaSchema, pageSchema } from "vuesho/schema";
import { baseTheme, defineTheme } from "vuesho/theme";
import { ogImagePlugin, type OGImageProps } from "vuesho/og";
import { lucideIconsPlugin } from "vuesho/lucide-icons";
import { statusBadgesPlugin } from "vuesho/status-badges";
import { googleFonts } from "takumi-js/helpers";
import type { PluginTheme, Theme, ThemeSlots, ViewPageOf } from "vuesho/client";
import type { StandardSchemaV1 } from "vuesho/content";
import type { PartSlots } from "../../src/theme/layouts/layout-slots";
import type { DocsSlots } from "vuesho/ui/layouts/docs";
import type { AIChatOptions } from "vuesho/ui/layouts/shared";
import type { DocsPageSlots } from "vuesho/ui/layouts/docs/page";
import type { GlassSlots } from "vuesho/ui/layouts/glass";
import type { HomeSlots } from "vuesho/ui/layouts/home";
import type { DocsSlots as NotebookSlots } from "vuesho/ui/layouts/notebook";
import type { DocsPageSlots as NotebookPageSlots } from "vuesho/ui/layouts/notebook/page";
import type { DocsSlots as SpaciousSlots } from "vuesho/ui/layouts/spacious";
import type { DocsPageSlots as SpaciousPageSlots } from "vuesho/ui/layouts/spacious/page";
import defaultTheme from "vuesho/theme/default";
import DocsLayout from "vuesho/layouts/docs";
import GlassLayout from "vuesho/layouts/glass";
import NotebookLayout from "vuesho/layouts/notebook";
import { Callout } from "vuesho/ui/components/callout";
import { ImageZoom } from "vuesho/ui/components/image-zoom";
import { z } from "zod";

// These tests check the types of the builder from the declarations of the build, as a site reads them. Each
// `@ts-expect-error` is an assertion: one without an error fails `types:check`.

interface DocsData {
  title: string;
  description?: string;
}
interface BlogData {
  title: string;
  date: Date;
  tags: string[];
}

const docs: Source<{ pageData: DocsData; metaData: { title?: string } }> = { files: [] };
const blog: Source<{ pageData: BlogData; metaData: { title?: string } }> = { files: () => [] };
const i18n = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" });

interface ReleaseProps {
  releases: { version: string; date: Date }[];
}

/** A plugin factory generic over the site, so that its views join the site's types and it gets the site's pages. */
function releasesPlugin<C extends AppShape>(): Plugin<C, { views: { releases: ReleaseProps } }> {
  return {
    name: "test:releases",
    routes({ createView }) {
      createView({
        path: "/releases",
        view: () => ({ type: "releases", props: { releases: [] } }),
      });
    },
  };
}

interface BlogIndexProps {
  posts: ({ url: string; date: Date } | undefined)[];
}

function blogPlugin<C extends AppShape>(): Plugin<C, { views: { "blog.index": BlogIndexProps } }> {
  return {
    name: "test:blog",
    routes({ createView }) {
      createView({
        path: "/blog",
        view: () => ({ type: "blog.index", props: { posts: [] } }),
      });
    },
  };
}

const site = createSite({ docs, blog }, { i18n });
const app = site
  .plugins(
    releasesPlugin(),
    blogPlugin(),
    recommendedPreset({
      sitemap: {
        filter: ({ page }) => page?.type !== "blog" || page.data.tags.length > 0,
        getEntry(entry, env) {
          expectTypeOf(env.lang).toEqualTypeOf<"en" | "cn">();
          if (env.page?.type === "blog") expectTypeOf(env.page.data).toEqualTypeOf<BlogData>();
          return { ...entry, priority: env.route ? 1 : 0.8 };
        },
      },
      rss: {
        filter: ({ page }) => page?.type === "blog",
        channel: ({ lang }) => ({ title: lang === "cn" ? "博客" : "Blog" }),
        getItem: (item, { page }) =>
          page.type === "blog" ? { ...item, categories: page.data.tags } : item,
        // @ts-expect-error an item has a title
        additionalItems: [{ link: "/release" }],
      },
    }),
  )
  .config({
    ui: {
      layoutProps: { links: [{ text: "Blog", url: "/blog" }] },
      translations: { cn: { "Search(search trigger)": "搜索", displayName: "中文" } },
    },
  });

test("an audience names the cookies it comes from, one at least", () => {
  const staff: Source = {
    files: ({ audience }) => (audience === "staff" ? [] : []),
    audience: { cookies: ["session", "__Secure-session"], get: () => "staff" },
  };
  const none: Source = {
    files: () => [],
    // @ts-expect-error: a request without any of the cookies has no audience
    audience: { cookies: [], get: () => "staff" },
  };
  void [staff, none];
});

test("the page data narrows by the type of a page", () => {
  type Page = (typeof app)["~types"] extends { content: infer C extends AppShape } | undefined
    ? C["page"]
    : never;
  expectTypeOf<Page["type"]>().toEqualTypeOf<"docs" | "blog">();

  function read(page: Page) {
    if (page.type === "blog") expectTypeOf(page.data).toEqualTypeOf<BlogData>();
    else expectTypeOf(page.data).toEqualTypeOf<DocsData>();
  }
  void read;
});

test("a page with custom props has them typed", () => {
  function check(ctx: SiteContext<typeof app>) {
    const page = ctx.getPage("/guide", { props: { framework: "vue" } });
    expectTypeOf(page!.props).toEqualTypeOf<Record<string, unknown> | undefined>();
  }
  void check;
});

test("the sources of a site are typed by their keys", () => {
  function check(ctx: SiteContext<typeof app>) {
    expectTypeOf(ctx.getSources()).toEqualTypeOf<ReadonlyMap<"docs" | "blog", Source>>();
    // @ts-expect-error: not a key of a source of the site
    ctx.getSources().get("notes");
  }
  void check;
});

test("languages are the site's", () => {
  expectTypeOf<SiteLang<typeof app>>().toEqualTypeOf<"en" | "cn">();
  function check(ctx: SiteContext<typeof app>) {
    ctx.localizePath("cn", "/");
    // @ts-expect-error: not a language of the site
    ctx.localizePath("fr", "/");
    expectTypeOf(ctx.languages).toEqualTypeOf<readonly ("en" | "cn")[]>();
  }
  void check;

  // @ts-expect-error: a language the site doesn't have
  site.config({ ui: { translations: { fr: {} } } });
  // @ts-expect-error: a key that neither the UI nor a plugin has
  site.config({ ui: { translations: { cn: { "Not a key": "" } } } });
  site.config({ ui: { translations: { cn: { "Footnotes(footnotes)": "脚注" } } } });
  // The keys a plugin declares in its types join those of the UI.
  const greeting: Plugin<AppShape, { translations: "Hello(greeting)" }> = {
    name: "greeting",
    translations: { cn: { "Hello(greeting)": "你好" } },
  };
  site.plugins(greeting).config({ ui: { translations: { cn: { "Hello(greeting)": "你好" } } } });
  // @ts-expect-error: the texts a plugin gives are for the keys of its types
  void ({ name: "greeting", translations: { cn: { Hi: "嗨" } } } satisfies typeof greeting);

  site.config({ site: { languages: { cn: { lang: "zh-CN", label: "中文", name: "文档" } } } });
  // A key that isn't a language of the site is a language of another site, whose `link` the site checks when it starts.
  site.config({
    site: { languages: { fr: { label: "Français", link: "https://fr.example.com" } } },
  });
  // @ts-expect-error: not a field of a language
  site.config({ site: { languages: { cn: { dir: "rtl" } } } });
  site.config({
    ui: {
      layoutProps({ lang }) {
        expectTypeOf(lang).toEqualTypeOf<"en" | "cn">();
        return { nav: { title: this.getSite(lang).name } };
      },
      colorMode: { default: "dark", fixed: true },
    },
  });
  site.config({ ui: { colorMode: { default: "light", hotKey: "t" } } });
  site.config({ ui: { colorMode: { hotKey: false } } });
  site.config({ ui: { colorMode: { fixed: true, hotKey: false } } });
  // @ts-expect-error: a color mode the reader can't choose has no hot key
  site.config({ ui: { colorMode: { fixed: true, hotKey: "d" } } });
  site.config({ ui: { colorMode: { storageKey: "acme-theme", attribute: "data-theme" } } });
  // @ts-expect-error: a color mode the reader can't choose keeps no pick
  site.config({ ui: { colorMode: { fixed: true, storageKey: "acme-theme" } } });
  // @ts-expect-error: the color mode applies as the class or a `data-*` attribute
  site.config({ ui: { colorMode: { attribute: "theme" } } });
  // @ts-expect-error: a key, not a function of the event: a combination of keys is a component of the site
  site.config({ ui: { colorMode: { hotKey: (e: KeyboardEvent) => e.altKey } } });
  // @ts-expect-error: not a color mode
  site.config({ ui: { colorMode: { default: "sepia" } } });
  // @ts-expect-error: not an option of the color mode
  site.config({ ui: { colorMode: { forced: true } } });
  // @ts-expect-error: the switch of the layouts is the one of the color mode
  site.config({ ui: { layoutProps: { themeSwitch: { enabled: false } } } });
  site.config({ ui: { layoutProps: { colorModeSwitch: { mode: "light-dark-system" } } } });

  const single = createSite(docs);
  expectTypeOf<SiteLang<typeof single>>().toEqualTypeOf<string>();
  single.config({ ui: { translations: { "Footnotes(footnotes)": "Notes" } } });
  // @ts-expect-error: the texts by language on a site without languages
  single.config({ ui: { translations: { cn: { "Footnotes(footnotes)": "脚注" } } } });
});

test("`defineI18n()` takes every `hideLocale` of Fumadocs", () => {
  defineI18n({ languages: ["en", "cn"], defaultLanguage: "en", hideLocale: "default-locale" });
  defineI18n({ languages: ["en", "cn"], defaultLanguage: "en", hideLocale: "always" });
  // @ts-expect-error: not a mode of `hideLocale`
  defineI18n({ languages: ["en", "cn"], defaultLanguage: "en", hideLocale: "sometimes" });
});

test("`Callout` takes the types of callout of the source", () => {
  h(Callout, { type: "warn", title: "Note" });
  // @ts-expect-error: not a type of callout
  h(Callout, { type: "wran" });
});

/** The props of a component, as Vue's tools check those of a tag with `checkUnknownProps`, given as an object literal. */
type TagProps<T> = T extends abstract new (...args: never[]) => { $props: infer P } ? P : never;

test("a component of the UI takes the attributes of its element, as in Fumadocs UI", () => {
  const callout: TagProps<typeof Callout> = { type: "warn", id: "note", "aria-label": "Note" };
  const zoom: TagProps<typeof ImageZoom> = { src: "/a.png", width: 640, height: 200, title: "A" };
  const image: TagProps<typeof client.Image> = { src: "/a.png", loading: "eager", quality: 80 };
  const link: TagProps<typeof client.Link> = { href: "/a", target: "_blank", rel: "noreferrer" };
  // @ts-expect-error: not an attribute of an image
  const anchor: TagProps<typeof ImageZoom> = { href: "/a" };
  void [callout, zoom, image, link, anchor];
});

test("`createVueElement()` takes `outputs` for an opening token that replaces the lines of `from`", () => {
  function check(state: StateCore, from: Token) {
    // @ts-expect-error `outputs` are of an opening token
    createVueElement(state, "Card", {}, -1, from, { markdown: "" });
    // @ts-expect-error `outputs` replace the lines of `from`
    createVueElement(state, "Card", {}, 1, undefined, { markdown: "" });
    createVueElement(state, "Card", {}, 1, from, { markdown: "" });
  }
  void check;
});

test("an instance of markdown-it and its tokens come from the site's own `markdown-it`", () => {
  const md = new MarkdownIt();
  blockId(md);
  const [open] = md.parse("# Hello", {});
  numberInToc(open!, "step", "steps");
  getStructuredData(open!).push({ content: "Hello", heading: "hello", table: "t" });
  // @ts-expect-error a record has `content`
  getStructuredData(open!).push({ text: "Hello" });
});

test("a highlighter of the site is created at once, with `codeToHast()`, and not beside `themes`", () => {
  const highlighter = () => createHighlights();
  void ({ highlight: { highlighter } } satisfies MarkdownOptions);
  // @ts-expect-error `themes` are those of the built-in highlighter
  void ({ highlight: { themes: {}, highlighter } } satisfies MarkdownOptions);
  // @ts-expect-error A highlighter that a promise gives
  void ({ highlight: { highlighter: async () => highlighter() } } satisfies MarkdownOptions);
  // @ts-expect-error An object without `codeToHast()`
  void ({ highlight: { highlighter: () => ({}) } } satisfies MarkdownOptions);
});

test("unknown keys are type errors", () => {
  // @ts-expect-error: not a hook
  site.plugins({ name: "a", getPageBodyy() {} });
  // @ts-expect-error: not a content option
  createSite(docs, { unknown: true });
  // @ts-expect-error: the plugins of the site go in `.plugins()`
  createSite(docs, { plugins: [] });
  // @ts-expect-error: the theme picks the layout
  site.config({ ui: { layout: "notebook" } });
  // @ts-expect-error: the config has the props every layout shares, the theme the others
  site.config({ ui: { layoutProps: { tabMode: "navbar" } } });
  // @ts-expect-error: the props of the page are in the theme
  site.config({ ui: { pageProps: { full: true } } });
});

test("a plugin created from the site has the types of the plugins it returns, and the site's sources", () => {
  /** A factory that creates its plugin from the sources of the site. */
  const fromSources =
    <C extends AppShape>() =>
    (
      site: Pick<Context<C>, "getSources">,
    ): Plugin<C, { views: { counted: { count: number } } }> => ({
      name: "test:counted",
      routes({ createView }) {
        const count = site.getSources().size;
        createView({ path: "/counted", view: () => ({ type: "counted", props: { count } }) });
      },
    });
  // A function can return plugins that are created from the site too.
  const created = site.plugins([
    (site) => {
      expectTypeOf(site.getSources()).toEqualTypeOf<ReadonlyMap<"docs" | "blog", Source>>();
      // @ts-expect-error: the site gives the plugin its sources only, until it starts
      void site.getPages;
      return [releasesPlugin(), false, fromSources()];
    },
  ]);
  expectTypeOf<SitePageType<typeof created>>().toEqualTypeOf<
    "docs" | "blog" | "counted" | "releases"
  >();
  expectTypeOf<PageOf<typeof created, "counted">["props"]>().toEqualTypeOf<{ count: number }>();

  // @ts-expect-error: not a hook of the plugin it returns
  site.plugins(() => ({ name: "a", getPageBodyy() {} }));
  // @ts-expect-error: not a key of a plugin it returns in a list
  site.plugins([() => [{ name: "a" }, { name: "b", thme: "acme/theme" }]]);
});

test("a plugin returns the views it declares", () => {
  const typed = <C extends AppShape>(): Plugin<C, { views: { a: { count: number } } }> => ({
    name: "test:a",
    routes({ createView }) {
      createView({ path: "/a", view: () => ({ type: "a", props: { count: 1 } }) });
      // @ts-expect-error: a view type it doesn't declare
      createView({ path: "/b", view: () => ({ type: "b", props: { count: 1 } }) });
      // @ts-expect-error: the props of another type
      createView({ path: "/c", view: () => ({ type: "a", props: { count: "1" } }) });
    },
  });
  void typed;

  const untyped: Plugin = {
    name: "test:untyped",
    routes({ createView }) {
      // @ts-expect-error: a plugin without declared views has none
      createView({ path: "/a", view: () => ({ type: "a", props: {} }) });
    },
  };
  void untyped;
});

test("`nitro` of a plugin takes the options that plugins set, and no option Nitro reads while it loads", () => {
  const traced: Plugin = { name: "test:traced", nitro: { traceDeps: ["sharp*"] } };
  // @ts-expect-error: Nitro chooses the preset while it loads the options
  const preset: Plugin = { name: "test:preset", nitro: { preset: "vercel" } };
  // The Vite plugin merges the route rules of the plugins into the Vite config, before Nitro loads it.
  const rules: Plugin = {
    name: "test:rules",
    nitro: { routeRules: { "/a": { prerender: false } } },
  };
  const hooks: Plugin = {
    name: "test:hooks",
    // @ts-expect-error: Nitro registers the hooks before the options of the plugins apply
    nitro: { hooks: { compiled: () => {} } },
  };
  void [traced, preset, rules, hooks];
});

test("a view and a custom page take the content pages whose content they show, and the browser has each one as a component", () => {
  const notes: Plugin<AppShape, { views: { notes: object } }> = {
    name: "test:notes",
    routes({ createView }) {
      createView({
        path: "/notes",
        view: () => ({ type: "notes", props: {} }),
        contentOf: ({ lang }) => ({ first: this.getPages(lang)[0]! }),
      });
      createView({
        path: "/other",
        view: () => ({ type: "notes", props: {} }),
        // @ts-expect-error: the content is that of a content page
        contentOf: () => ({ first: { html: "<p>Note</p>" } }),
      });
    },
  };
  void notes;
  expectTypeOf<ViewPage["contentOf"]>().toEqualTypeOf<Record<string, Component>>();
  expectTypeOf<CustomPage["contentOf"]>().toEqualTypeOf<Record<string, Component>>();
});

test("a theme of a site whose plugins declare no view or body names none", () => {
  const plain = createSite(docs).config({});
  const Any = defineComponent({ setup: () => () => null });
  defineTheme<typeof plain>({ views: {} });
  // @ts-expect-error: no plugin of the site declares a view
  defineTheme<typeof plain>({ views: { other: Any } });
  // @ts-expect-error: `images` merged into `bodies`
  defineTheme<typeof plain>({ images: {} });
  // @ts-expect-error: no plugin of the site declares a body
  defineTheme<typeof plain>({ bodies: { other: Any } });
});

test("a plugin gives pages the bodies it declares, and a theme renders each with a component of its props", () => {
  interface NoteProps {
    text: string;
    date: Date;
  }
  type Notes<C extends AppShape> = Plugin<C, { bodies: { note: NoteProps } }>;
  const notes = <C extends AppShape>(): Notes<C> => ({
    name: "test:notes",
    getPageBody(page) {
      if (page.url === "/a") return { type: "note", props: { text: "a", date: new Date() } };
      return { html: "<p>HTML</p>" };
    },
  });
  const wrongProps: Notes<AppShape> = {
    name: "test:notes",
    // @ts-expect-error: the props of another type
    getPageBody: () => ({ type: "note", props: { text: 1, date: new Date() } }),
  };
  const wrongType: Notes<AppShape> = {
    name: "test:notes",
    // @ts-expect-error: a body type it doesn't declare
    getPageBody: () => ({ type: "other", props: {} }),
  };
  void [wrongProps, wrongType];
  const untyped: Plugin = {
    name: "test:untyped",
    // @ts-expect-error: a plugin without declared bodies has none
    getPageBody: () => ({ type: "note", props: {} }),
  };
  void untyped;

  /** The props of a body arrive as JSON, so the `Date` of `NoteProps` is a string here. */
  const Note = defineComponent({
    props: { text: { type: String, required: true }, date: { type: String, required: true } },
    setup: () => () => null,
  });
  const Wrong = defineComponent({
    props: { text: { type: Number, required: true } },
    setup: () => () => null,
  });
  const withNotes = createSite(docs).plugins(notes()).config({});
  defineTheme<typeof withNotes>({ bodies: { note: Note } });
  defineTheme<typeof withNotes>({ bodies: { note: async () => ({ default: Note }) } });
  // @ts-expect-error: not a body of a plugin
  defineTheme<typeof withNotes>({ bodies: { other: Note } });
  // @ts-expect-error: the component receives other props
  defineTheme<typeof withNotes>({ bodies: { note: Wrong } });
  // A prop of the body can have a default, and the component props of its own with defaults.
  const Defaulted = defineComponent({
    props: {
      text: { type: String, required: true },
      date: { type: String, default: "" },
      components: { type: Object as PropType<Record<string, Component>>, default: () => ({}) },
    },
    setup: () => () => null,
  });
  defineTheme<typeof withNotes>({ bodies: { note: Defaulted } });
  defineTheme<typeof withNotes>({ bodies: { note: async () => ({ default: Defaulted }) } });

  const plugin = { bodies: { note: Note } } satisfies PluginTheme<{
    bodies: { note: NoteProps };
  }>;
  void plugin;
  // @ts-expect-error: a body of the plugin without a component
  const missing: PluginTheme<{ bodies: { note: NoteProps } }> = { bodies: {} };
  void missing;
});

test("a plugin renders a body it declares alone, and the theme's component receives its props as JSON", () => {
  interface CardProps {
    title: string;
    date: Date;
  }
  type Cards<C extends AppShape> = Plugin<C, { bodies: { card: CardProps } }>;
  const cards = <C extends AppShape>(): Cards<C> => ({
    name: "test:cards",
    routes({ createApi }) {
      createApi({
        path: "/card.html",
        GET: async () =>
          new Response(
            await this.getBodyHtml({ type: "card", props: { title: "A", date: new Date() } }),
          ),
      });
    },
  });
  /** `getBodyHtml()` gives the props as JSON, so the `Date` of `CardProps` is a string here. */
  const Card = defineComponent({
    props: { title: { type: String, required: true }, date: { type: String, required: true } },
    setup: () => () => null,
  });
  const Dated = defineComponent({
    props: { title: { type: String, required: true }, date: { type: Date, required: true } },
    setup: () => () => null,
  });
  const withCards = createSite(docs).plugins(cards()).config({});
  defineTheme<typeof withCards>({ bodies: { card: Card } });
  // @ts-expect-error: the component expects a `Date`, which JSON doesn't carry
  defineTheme<typeof withCards>({ bodies: { card: Dated } });
});

test("`ogImagePlugin()` types the template of its images, which a site's theme can replace", () => {
  const withOg = createSite(docs).plugins(ogImagePlugin()).config({});
  const Template = defineComponent({
    props: {
      page: { type: Object as PropType<OGImageProps["page"]>, required: true },
      site: { type: Object as PropType<OGImageProps["site"]>, required: true },
    },
    setup: () => () => null,
  });
  const Wrong = defineComponent({
    props: { title: { type: String, required: true } },
    setup: () => () => null,
  });
  defineTheme<typeof withOg>({ bodies: { "og-image": Template } });
  defineTheme<typeof withOg>({ bodies: { "og-image": async () => ({ default: Template }) } });
  // @ts-expect-error: the component receives other props
  defineTheme<typeof withOg>({ bodies: { "og-image": Wrong } });
  const plugin = { bodies: { "og-image": Template } } satisfies PluginTheme<{
    bodies: { "og-image": OGImageProps };
  }>;
  void plugin;
  ogImagePlugin<AppShape>({
    filter: ({ path }) => !path.startsWith("/internal/"),
    options: ({ lang }) => ({
      fonts: googleFonts(lang === "ja" ? ["Inter", "Noto Sans JP"] : ["Inter"]),
    }),
  });
  // @ts-expect-error: the plugin sets the format of the images
  ogImagePlugin({ options: { format: "png" } });
});

test("the views of the plugins of a site reach `PageOf`", () => {
  expectTypeOf<SitePageType<typeof app>>().toEqualTypeOf<
    "docs" | "blog" | "releases" | "blog.index"
  >();

  type Index = PageOf<typeof app, "blog.index">;
  expectTypeOf<Index["type"]>().toEqualTypeOf<"blog.index">();
  // The props are JSON, so a `Date` is a string.
  expectTypeOf<Index["props"]>().toEqualTypeOf<{
    posts: ({ url: string; date: string } | null)[];
  }>();
  expectTypeOf<PageOf<typeof app, "releases">["props"]>().toEqualTypeOf<{
    releases: { version: string; date: string }[];
  }>();

  expectTypeOf<Index["pageData"]>().toEqualTypeOf<PageData>();

  type Post = PageOf<typeof app, "blog">;
  expectTypeOf<Post["type"]>().toEqualTypeOf<"blog">();
  expectTypeOf<Post["data"]>().toEqualTypeOf<{ title: string; date: string; tags: string[] }>();
  expectTypeOf<Post["pageData"]>().toEqualTypeOf<PageData>();
  expectTypeOf<Post["Content"]>().toEqualTypeOf<Component>();
  // @ts-expect-error: a content page has no props without a plugin rendering it as a view
  void ({} as Post).props;

  // @ts-expect-error: no view of this name
  expectTypeOf<PageOf<typeof app, "blog.post">>().toBeNever();
});

test("the context of the site", () => {
  expectTypeOf<SiteContext<typeof app>>().toEqualTypeOf<
    Context<NonNullable<(typeof app)["~types"]>["content"]>
  >();
  function render(ctx: SiteContext<typeof app>) {
    expectTypeOf(ctx.getContentRender)
      .parameter(0)
      .toEqualTypeOf<"docs" | "blog" | readonly ("docs" | "blog")[] | undefined>();
    // @ts-expect-error: not a source key
    ctx.getContentRender("notes");
    expectTypeOf(ctx.revalidateLoader).parameter(0).toEqualTypeOf<"docs" | "blog" | undefined>();
    // @ts-expect-error: not a source key
    ctx.invalidateLoader("notes");
  }
  void render;
});

test("`getPageRender()` takes any path and gives the render of its page", () => {
  function render(ctx: SiteContext<typeof app>) {
    expectTypeOf(ctx.getPageRender).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(ctx.getPageRender("/")).toEqualTypeOf<"static" | "dynamic" | undefined>();
  }
  void render;
});

// A collection gets its files from the build, so these sites are only read for their types.
function collections() {
  const docs = defineDocs({ dir: "content/docs" });
  const posts = defineCollections({
    type: "doc",
    dir: "content/blog",
    schema: pageSchema.extend({ date: z.string(), tags: z.array(z.string()) }),
    lastModified: true,
  });
  const app = createSite({
    docs: docs.toSource(),
    blog: posts.toSource({ baseDir: "blog" }),
  }).config({});
  return { docs, posts, app };
}

test("the schemas of collections type `page.data`, with no annotation", () => {
  type App = ReturnType<typeof collections>["app"];
  type Page = NonNullable<App["~types"]>["content"]["page"];
  function read(page: Page) {
    if (page.type === "blog") {
      expectTypeOf(page.data.date).toEqualTypeOf<string>();
      expectTypeOf(page.data.tags).toEqualTypeOf<string[]>();
      expectTypeOf(page.data.lastModified).toEqualTypeOf<Date | undefined>();
      expectTypeOf(page.data.icon).toEqualTypeOf<string | Component | undefined>();
    } else {
      expectTypeOf(page.data).toEqualTypeOf<DefaultPageData>();
      expectTypeOf(page.data.draft).toEqualTypeOf<boolean | undefined>();
      expectTypeOf(page.data.icon).toEqualTypeOf<string | Component | undefined>();
      expectTypeOf(page.data.date).toEqualTypeOf<Date | undefined>();
      // @ts-expect-error: a collection without `lastModified: true` has no date
      void page.data.lastModified;
    }
  }
  void read;

  expectTypeOf<DefaultPageData>().toEqualTypeOf<z.output<typeof pageSchema>>();
  expectTypeOf<MetaData>().toEqualTypeOf<z.output<typeof metaSchema>>();
  type Meta = NonNullable<App["~types"]>["content"]["meta"];
  expectTypeOf<Extract<Meta, { type: "docs" }>["data"]>().toEqualTypeOf<MetaData>();

  // The browser receives the data as JSON, so a `Date` is a string.
  expectTypeOf<PageOf<App, "blog">["data"]["lastModified"]>().toEqualTypeOf<string | undefined>();
  expectTypeOf<PageOf<App, "docs">["data"]["date"]>().toEqualTypeOf<string | undefined>();
  expectTypeOf<PageOf<App, "docs">["data"]["icon"]>().toEqualTypeOf<string | undefined>();
  expectTypeOf<Extract<Meta, { type: "docs" }>["data"]["icon"]>().toEqualTypeOf<
    string | Component | undefined
  >();
});

test('the schema of a collection of `type: "meta"` types its data files', () => {
  // A collection gets its files from the build, so it is only read for its types.
  const authors = () =>
    defineCollections({
      type: "meta",
      dir: "authors",
      schema: z.object({ name: z.string(), url: z.string().optional() }),
    });
  type File = ReturnType<ReturnType<typeof authors>["toSource"]>["files"][number];
  type Data = Extract<File, { type: "meta" }>["data"];
  expectTypeOf<Data["name"]>().toEqualTypeOf<string>();
  expectTypeOf<Data["url"]>().toEqualTypeOf<string | undefined>();
  expectTypeOf<Extract<File, { type: "page" }>["data"]>().toBeNever();
  // @ts-expect-error: a collection of data files has no `lastModified`
  const dated = () => defineCollections({ type: "meta", dir: "authors", lastModified: true });
  void dated;
});

test("a collection takes the options of its function only", () => {
  function options() {
    // @ts-expect-error: an option of `fumadocs-mdx` that doesn't exist here
    defineDocs({ docs: { async: true } });
    defineDocs({ docs: { markdown: (site) => ({ ...site, markdownItPlugins: [] }) } });
    defineCollections({ type: "doc", dir: "blog", markdown: () => ({ highlight: {} }) });
    // @ts-expect-error: a function of the config's options, which it may spread
    defineDocs({ docs: { markdown: { imageSize: false } } });
    // @ts-expect-error: the options of the MDX compiler of `fumadocs-mdx`
    defineDocs({ docs: { mdxOptions: {} } });
    // @ts-expect-error: not a compile option
    defineDocs({ docs: { markdown: () => ({ mdastPlugins: [] }) } });
    // @ts-expect-error: `meta.json` files don't compile
    defineDocs({ meta: { markdown: {} } });
    // @ts-expect-error: a dynamic collection is a source of its own
    defineDocs({ docs: { dynamic: true } });
    // @ts-expect-error: not an option of a collection
    defineCollections({ type: "doc", dir: "blog", postprocess: {} });
    // @ts-expect-error: a collection has a folder
    defineCollections({ type: "doc" });
    // @ts-expect-error: the frontmatter of a page must fit `PageData`, like a title that is text
    defineDocs({ docs: { schema: z.object({ title: z.number() }) } });
    // @ts-expect-error: not an option of a collection
    defineCollections({ type: "doc", dir: "blog", async: true });

    const posts = defineCollections({
      type: "doc",
      dir: "blog",
      schema: pageSchema.extend({ date: z.string() }),
    });
    const source = posts.toSource();
    expectTypeOf(source.files[0]!).toExtend<{ type: "page" | "meta" }>();
    const site = createSite({ posts: source });
    type Page = NonNullable<(typeof site)["~types"]>["content"]["page"];
    expectTypeOf<Page["data"]["date"]>().toEqualTypeOf<string>();

    const notes = defineDocs({
      dir: "notes",
      docs: { schema: ({ path }) => pageSchema.extend({ file: z.string().default(path) }) },
      meta: {
        schema: ({ source }) => metaSchema.extend({ size: z.number().default(source.length) }),
      },
    });
    const app = createSite({ notes: notes.toSource() }).config({});
    expectTypeOf<PageOf<typeof app, "notes">["data"]["file"]>().toEqualTypeOf<string>();
    type Meta = NonNullable<(typeof app)["~types"]>["content"]["meta"];
    expectTypeOf<Meta["data"]["size"]>().toEqualTypeOf<number>();
    defineDocs({
      docs: {
        // @ts-expect-error: the function receives the file, not the frontmatter
        schema: ({ title }) => pageSchema.extend({ name: z.string().default(title) }),
      },
    });
  }
  void options;
});

// A layout of these tests declares a slot of its own.
declare module "vuesho/client" {
  interface ThemeSlots {
    "my-layout-aside": unknown;
  }
}

/** A plugin declares the fields of the page data it sets in its types. */
const readingTimePlugin = <C extends AppShape>(): Plugin<
  C,
  { pageData: { readingTime?: number } }
> => ({
  name: "reading-time",
  transformPage: (_data, { page }) => (page?.type === "blog" ? { readingTime: 3 } : undefined),
});

test("the page data has the fields core and plugins declare", () => {
  site.plugins(readingTimePlugin());
  const wrong = <C extends AppShape>(): Plugin<C, { pageData: { readingTime?: number } }> => ({
    name: "reading-time",
    // @ts-expect-error: a field of another type
    transformPage: () => ({ readingTime: "3" }),
  });
  void wrong;
  // A plugin names the fields of its page data that rules give among those it declares.
  const named = <C extends AppShape>(): Plugin<C, { pageData: { readingTime?: number } }> => ({
    name: "reading-time",
    pageData: ["readingTime"],
  });
  const misnamed = <C extends AppShape>(): Plugin<C, { pageData: { readingTime?: number } }> => ({
    name: "reading-time",
    // @ts-expect-error: a field the plugin doesn't declare
    pageData: ["readTime"],
  });
  void [named, misnamed];
  // @ts-expect-error: a field no plugin declares
  site.plugins({ name: "typo", transformPage: () => ({ titel: "Home" }) });
  site.plugins({
    name: "about",
    routes({ createView }) {
      // @ts-expect-error: a misspelled field of the data of a view
      createView({ path: "/about", data: { titel: "About" }, view: () => undefined });
    },
  });
  // `definePage()` is a macro compiled out of the page, so it is never called here.
  void (() => {
    // @ts-expect-error: the same in the options of a custom page
    definePage({ data: { titel: "About" } });
  });
});

test("the hooks of page data, the loader, the files of pages and the repository", () => {
  site.plugins({
    name: "data",
    transformPage(data, env) {
      expectTypeOf(data).toEqualTypeOf<Readonly<PageData>>();
      expectTypeOf(env.path).toEqualTypeOf<string>();
      // @ts-expect-error: the URL of the page is `path`
      void env.pathname;
      return { githubUrl: undefined, noindex: true, layout: "wide", markdownUrl: "/a.md" };
    },
    configureLoader(input) {
      expectTypeOf(input).toEqualTypeOf<Readonly<Partial<LoaderOptions>>>();
      return { url: (slugs) => `/${slugs.join("/")}` };
    },
    getPageCreatedAt(page) {
      return page.type === "blog" ? page.data.date : undefined;
    },
    configure() {
      expectTypeOf(this.getLoader().getPages()[0]!.url).toEqualTypeOf(this.getPages()[0]!.url);
      expectTypeOf(this.getLoader().getPages()[0]!.data.title).toEqualTypeOf(
        this.getPages()[0]!.data.title,
      );
      expectTypeOf(this.getFileUrl("content/a.mdx")).toEqualTypeOf<string | undefined>();
    },
    routes({ createApi }) {
      createApi({
        path: "/packages/[pkg]-v[version]",
        render: "static",
        staticParams: [{ pkg: "vue", version: "3" }],
        GET: () => new Response(),
      });
      // @ts-expect-error: a value is a string
      createApi({ path: "/[n]", staticParams: [{ n: 1 }], GET: () => new Response() });
      // @ts-expect-error: an entry is an object of values by name
      createApi({ path: "/[n]", staticParams: ["a"], GET: () => new Response() });
    },
  });
  // @ts-expect-error: `getPageCreatedAt` gives a `Date`
  site.plugins({ name: "created", getPageCreatedAt: () => "2026-01-31" });

  site.config({
    site: { git: { provider: "gitlab", url: "https://git.acme.dev", user: "a", repo: "b" } },
  });
  // @ts-expect-error: a host it doesn't link
  site.config({ site: { git: { provider: "gitea", user: "a", repo: "b" } } });
  const Icon = defineComponent(() => () => h("svg"));
  site.config({
    ui: {
      layoutProps: {
        links: [
          { type: "icon", icon: Icon, text: "GitLab", url: "/" },
          { type: "icon", icon: "🦊", text: "Fox", url: "/fox" },
        ],
      },
    },
  });
});

test("the options of the loader take Vue nodes, and the loader's hooks of plugins read typed files", () => {
  const Icon = defineComponent(() => () => h("svg"));
  const docs: Source<{ pageData: { title: string; status?: string }; metaData: {} }> = {
    files: [],
  };
  createSite(docs, {
    icon: (name) => (name === "icon" ? Icon : h("svg")),
    pageTree: {
      transformers: [{ file: (node) => ({ ...node, name: h("b", "x") }) }],
    },
  }).plugins({
    name: "status",
    transformStorage({ storage }) {
      const file = storage.read("a.md");
      if (file?.format === "page")
        expectTypeOf(file.data.status).toEqualTypeOf<string | undefined>();
    },
    transformPageTree: {
      file(node, path) {
        const file = path ? this.storage.read(path) : undefined;
        if (file?.format === "page")
          expectTypeOf(file.data.status).toEqualTypeOf<string | undefined>();
        return node;
      },
    },
  });
  // A plugin written for any site fits this one.
  createSite(docs).plugins(statusBadgesPlugin(), lucideIconsPlugin());
  // @ts-expect-error: the loader's plugins are plugins of the site
  createSite(docs, { loaderPlugins: [] });
  // @ts-expect-error: the same for the option of the Fumadocs loader
  createSite(docs, { plugins: [] });
  // @ts-expect-error: the server's tree keeps the files of its nodes
  createSite(docs, { pageTree: { noRef: true } });
  expectTypeOf<PageTree.Item["name"]>().toEqualTypeOf<Renderable>();
});

test("a plugin adds to the pages of a source through page data and the frontmatter fields it reads", () => {
  interface Meta {
    method: string;
  }
  const meta: StandardSchemaV1<unknown, Meta> = {
    "~standard": { version: 1, vendor: "test", validate: (value) => ({ value: value as Meta }) },
  };
  const metaPlugin = <C extends AppShape>(): Plugin<C, { frontmatter: { _meta?: Meta } }> => ({
    name: "test:meta",
    frontmatter: { _meta: meta },
  });
  const withPlugins = site.plugins(readingTimePlugin(), metaPlugin()).config({});
  type Post = PageOf<typeof withPlugins, "blog">;
  expectTypeOf<Post["Content"]>().toEqualTypeOf<Component>();
  expectTypeOf<Post["pageData"]["readingTime"]>().toEqualTypeOf<number | undefined>();
  expectTypeOf<Post["data"]["_meta"]>().toEqualTypeOf<{ method: string } | undefined>();
  expectTypeOf<Post["data"]["title"]>().toEqualTypeOf<string>();
  // A site without the plugins has neither.
  // @ts-expect-error: no plugin of the site adds it
  void ({} as PageOf<typeof app, "blog">["pageData"]).readingTime;
  const wrongSchema = <C extends AppShape>(): Plugin<C, { frontmatter: { _meta?: Meta } }> => ({
    name: "test:meta",
    // @ts-expect-error: a schema of another output
    frontmatter: { _meta: meta as StandardSchemaV1<unknown, string> },
  });
  void wrongSchema;
  // @ts-expect-error: not a body
  site.plugins({ name: "cards", getPageBody: () => ({ view: { props: {} } }) });
});

test("the content of a site is sources: a collection is one through `toSource()`", () => {
  function content() {
    const { docs } = collections();
    // @ts-expect-error: a collection, not its source
    createSite(docs);
    // @ts-expect-error: not a source
    createSite({ docs: { pages: [] } });
    createSite({ notes: { baseDir: "notes", files: [] } });
  }
  void content;
});

test("the props of a custom page come from the server, as a value or from the env of the page", () => {
  // `definePage()` is a macro compiled out of the page, so it is never called here.
  void (() => {
    definePage({ props: { title: "About" } });
    definePage({
      staticParams: [{ tag: "news" }],
      props: async ({ params, lang, request }) => {
        expectTypeOf(params).toEqualTypeOf<Record<string, string | string[]>>();
        expectTypeOf(lang).toEqualTypeOf<string>();
        expectTypeOf(request).toEqualTypeOf<Request | undefined>();
        // `undefined` means there is no page there, and the not found page shows.
        return params.tag ? { tag: params.tag } : undefined;
      },
    });
    definePage({ props: (env: PageRouteEnv) => ({ lang: env.lang }) });
    definePage<typeof app>({
      lang: "cn",
      props: ({ lang }) => {
        expectTypeOf(lang).toEqualTypeOf<"en" | "cn">();
        return { lang };
      },
    });
    // @ts-expect-error: not a language of the site
    definePage<typeof app>({ lang: "fr" });
    // @ts-expect-error: the props of a component are an object of props by name
    definePage({ props: "About" });
    // @ts-expect-error: a custom page writes its Markdown with the Markdown form of its component
    definePage({ markdown: () => "Text." });
    // @ts-expect-error: the same, from the function
    definePage({ props: () => "About" });
  });

  function read() {
    const page = usePage<typeof app>().value;
    if (page.kind === "custom") expectTypeOf(page.props).toEqualTypeOf<Record<string, unknown>>();
  }
  void read;
});

test("page routes: the views of plugins, `deriveRoutes`, custom pages and the env of their pages", () => {
  site.plugins({
    name: "pages",
    routes({ createView }) {
      createView({
        path: "/me",
        render: "dynamic",
        data: ({ request, lang }) => {
          expectTypeOf(request).toEqualTypeOf<Request | undefined>();
          expectTypeOf(lang).toEqualTypeOf<"en" | "cn">();
          return { title: "Me" };
        },
        view: () => undefined,
      });
    },
    deriveRoutes(_fns, { lang, routes }) {
      expectTypeOf(lang).toEqualTypeOf<"en" | "cn">();
      expectTypeOf(routes[0]!.pages[0]!.translations[0]!.lang).toEqualTypeOf<"en" | "cn">();
    },
    transformPage(_data, env) {
      if (env.page) expectTypeOf(env.route).toEqualTypeOf<undefined>();
      else expectTypeOf(env.route.path).toEqualTypeOf<string>();
    },
  });
  function read(ctx: SiteContext<typeof app>) {
    const [route] = ctx.getPageRoutes();
    if (route) void ctx.getPageData(route, route.path);
    // @ts-expect-error: the page data of a route is the one of a path of it
    void ctx.getPageData(route!);
  }
  void read;

  // `definePage()` takes the options of a custom page. It is a macro compiled out of the page, so it is never called.
  void (() => {
    definePage<never, "/blog/[slug]">({
      staticParams: [{ slug: "a" }],
      lang: "en",
      render: "static",
      data: ({ params }) => ({ title: params.slug }),
      props: ({ params }) => ({ slug: params.slug }),
    });
    // @ts-expect-error: `lang` is a language, or `false`
    definePage({ lang: true });
    // @ts-expect-error: an unknown option
    definePage({ title: "About" });
  });
});

const single = createSite(docs).config({});

function viewOf<K extends SitePageType<typeof app>>() {
  return defineComponent({
    props: { page: { type: Object as PropType<PageOf<typeof app, K>>, required: true } },
    setup: () => () => null,
  });
}

test("a theme gives content pages their layouts and the views of plugins their components", () => {
  const Post = viewOf<"blog">();
  const Index = viewOf<"blog.index">();
  const Releases = viewOf<"releases">();
  const Docs = (props: { page: PageOf<typeof app, "docs"> }) => h("p", props.page.url);
  Docs.props = ["page"];
  const lazyIndex = async () => ({ default: Index });

  defineTheme<typeof app>({
    extends: defaultTheme,
    layouts: { blog: Post, docs: Docs },
    views: { "blog.index": lazyIndex, releases: Releases },
  });
  defineTheme<typeof app>({
    extends: defaultTheme,
    layouts: { default: DocsLayout, docs: DocsLayout, blog: NotebookLayout },
  });

  // @ts-expect-error: not a source key or a layout name of the content
  defineTheme<typeof app>({ extends: defaultTheme, layouts: { "blog.post": Post } });
  // @ts-expect-error: a view is in `views`, not `layouts`
  defineTheme<typeof app>({ extends: defaultTheme, layouts: { releases: Releases } });
  // @ts-expect-error: a content page is in `layouts`, not `views`
  defineTheme<typeof app>({ extends: defaultTheme, views: { blog: Post } });
  // @ts-expect-error: not a view of a plugin
  defineTheme<typeof app>({ extends: defaultTheme, views: { "blog.post": Post } });
  // The views of plugins get their components from the themes of the plugins, and the site checks this when it
  // starts, so a theme needs neither `layouts` nor `views`.
  defineTheme<typeof app>({ extends: defaultTheme });
  // @ts-expect-error: the layout of the posts of the blog receives a view of releases
  defineTheme<typeof app>({ extends: defaultTheme, layouts: { blog: Releases } });
  // @ts-expect-error: `default` renders the pages of every source, not those of `blog` only
  defineTheme<typeof app>({ extends: baseTheme, layouts: { default: Post } });
  defineTheme<typeof app>({
    extends: defaultTheme,
    // @ts-expect-error: the same, imported by a function
    views: { "blog.index": async () => ({ default: Releases }) },
  });
  // @ts-expect-error: the built-in layouts render content pages, not views
  defineTheme<typeof app>({ extends: defaultTheme, views: { "blog.index": DocsLayout } });

  const OfPlugin = defineComponent({
    props: {
      page: {
        type: Object as PropType<ViewPageOf<{ releases: ReleaseProps }, "releases">>,
        required: true,
      },
    },
    setup: () => () => null,
  });
  const plugin = {
    views: { releases: OfPlugin },
    layouts: { changelog: DocsLayout },
  } satisfies PluginTheme<{ views: { releases: ReleaseProps } }>;
  // The app builds on it, so the theme of the site gives only the views of its own plugins.
  defineTheme<typeof app>({ extends: defaultTheme, views: { "blog.index": Index } });
  // @ts-expect-error: the component of a view of the plugin receives another page
  const wrong: PluginTheme<{ views: { releases: ReleaseProps } }> = { views: { releases: Index } };
  // @ts-expect-error: a view of the plugin without a component
  const missing: PluginTheme<{ views: { releases: ReleaseProps } }> = { views: {} };
  // @ts-expect-error: the theme of a plugin adds to the theme of the site, without a root of its own
  const rooted: PluginTheme = { Root: OfPlugin };
  void [plugin, wrong, missing, rooted];

  defineTheme({
    slots: { "page-bottom": Post, "layout-top": [Post, Index], "my-layout-aside": Post },
  });
  // @ts-expect-error: a slot no layout has
  defineTheme({ slots: { "page-botom": Post } });
  // @ts-expect-error: a slot that replaces a part renders one component
  defineTheme({ slots: { "nav-title": [Post, Index] } });
  // @ts-expect-error: the root's slot that replaces a part too
  defineTheme({ slots: { "search-dialog": [Post] } });

  // A source needs its own layout or `layouts.default`, which the site checks when it starts, so the types accept
  // these.
  defineTheme<typeof app>({ extends: baseTheme });
  defineTheme<typeof app>({ extends: baseTheme, layouts: { docs: Docs, blog: Post } });

  defineTheme<typeof single>({ layouts: { default: DocsLayout } });
  defineTheme<typeof single>({ extends: defaultTheme });
  defineTheme({ layouts: { anything: Post }, views: { anything: Post } });
});

type KnownSlotName = Exclude<keyof ThemeSlots, "my-layout-aside">;
type LayoutPartName<S> = keyof PartSlots<S, "layout">;
type PagePartName<S> = keyof PartSlots<S, "page">;

test("the layouts declare their slots in `ThemeSlots`, typed with the props of their part", () => {
  expectTypeOf<
    | LayoutPartName<DocsSlots>
    | PagePartName<DocsPageSlots>
    | LayoutPartName<NotebookSlots>
    | PagePartName<NotebookPageSlots>
    | LayoutPartName<GlassSlots>
    | LayoutPartName<SpaciousSlots>
    | PagePartName<SpaciousPageSlots>
    | LayoutPartName<HomeSlots>
  >().toExtend<KnownSlotName>();
  // The layout and its page both have a container, which a site tells apart by name.
  expectTypeOf<ThemeSlots["layout-container"]>().toEqualTypeOf<"replace">();
  expectTypeOf<ThemeSlots["page-container"]>().toEqualTypeOf<"replace">();

  const slots: DocsSlots = {
    "nav-title": (props) => h("a", { href: props.href, class: props.class }),
    "search-trigger-sm": (props) => h("button", { hidden: props.hideIfDisabled }),
  };
  // @ts-expect-error: a slot prop the part doesn't receive
  const wrong: DocsSlots = { "theme-switch": (props: { tabs: string[] }) => props.tabs };
  // @ts-expect-error: a slot the docs layout doesn't have
  const unknown: DocsSlots = { "sidebar-collapse-trigger": () => null };
  void [slots, wrong, unknown];
});

test("the slots that the theme of a plugin can fill are those the built-in layouts declare", () => {
  // The program of this package has every layout, so `ThemeSlots` has their slots besides those of the root.
  expectTypeOf<
    Omit<
      ThemeSlots,
      | "layout-top"
      | "layout-bottom"
      | "search-dialog"
      | "search-footer"
      | "image"
      | "my-layout-aside"
    >
  >().toEqualTypeOf<BuiltInLayoutSlots>();
});

test("the theme of a plugin package fills the slots of every built-in layout, and the theme of a site those it imports", () => {
  // The program holds only the theme, with the declarations of `vuesho/client`, as a plugin package's would. The
  // package's own program has every layout, which declare their slots, so it would hide a missing one.
  expect(diagnosticsOf("../fixtures/plugin-theme/theme.ts")).toEqual([]);
});

test("the slot composables take the slots of their kind, and a slot declared as `unknown` is of both", () => {
  void (() => {
    client.useAddingSlot("page-bottom");
    client.useAddingSlot("layout-top");
    client.useAddingSlot("my-layout-aside");
    client.useReplacingSlot("nav-title");
    client.useReplacingSlot("search-dialog");
    client.useReplacingSlot("my-layout-aside");
    // @ts-expect-error: `nav-title` replaces a part
    client.useAddingSlot("nav-title");
    // @ts-expect-error: `page-bottom` adds to a place
    client.useReplacingSlot("page-bottom");
    client.useWrappingSlot("page-content");
    client.useWrappingSlot("my-layout-aside");
    // @ts-expect-error: `page-bottom` adds to a place
    client.useWrappingSlot("page-bottom");
  });
  expectTypeOf<ThemeSlots["page-content"]>().toEqualTypeOf<"wrap">();
  expectTypeOf<ThemeSlots["sidebar-banner"]>().toEqualTypeOf<"add">();
  expectTypeOf<ThemeSlots["header"]>().toEqualTypeOf<"replace">();
});

/** The layouts are `.vue` files with `generic`, which type as functions, so their props are the first parameter. */
type PropsOf<C extends (props: never) => unknown> = Parameters<C>[0];

test("the options of the built-in UI are typed by its layout", () => {
  const page = {} as PageOf<typeof app, "docs">;
  const ofDocs: PropsOf<typeof DocsLayout> = { page, layoutProps: { tabMode: "top" } };
  const ofNotebook: PropsOf<typeof NotebookLayout> = {
    page,
    layoutProps: { tabMode: "navbar", nav: { mode: "top" } },
    pageProps: { tableOfContentPopover: { enabled: false } },
  };
  // @ts-expect-error: a prop of the notebook layout, on the docs layout
  const wrong: PropsOf<typeof DocsLayout> = { page, layoutProps: { tabMode: "navbar" } };
  const ofGlass: PropsOf<typeof GlassLayout> = {
    page,
    // @ts-expect-error: the page of the glass layout has no breadcrumb
    pageProps: { breadcrumb: {} },
  };
  // Props can hold components and functions, which the config can't.
  const slots: PropsOf<typeof DocsLayout> = {
    page,
    layoutProps: { nav: { title: defineComponent(() => () => h("b", "Vuesho")) } },
  };
  void [ofDocs, ofNotebook, wrong, ofGlass, slots];

  defineTheme<typeof app>({ extends: baseTheme, layouts: { default: NotebookLayout } });
});

test("`usePage()` narrows by the kind and the type of the page", () => {
  function read() {
    const page = usePage<typeof app>().value;
    if (page.kind === "custom") {
      expectTypeOf(page.params).toEqualTypeOf<Record<string, string | string[]>>();
      expectTypeOf(page.route).toEqualTypeOf<string>();
    } else if (page.kind === "not-found" || page.kind === "error") {
      expectTypeOf(page.pageData).toEqualTypeOf<PageData>();
    } else if (page.type === "blog") {
      expectTypeOf(page.kind).toEqualTypeOf<"content">();
      expectTypeOf(page.data.tags).toEqualTypeOf<string[]>();
      expectTypeOf(page.Content).toEqualTypeOf<Component>();
    } else if (page.type === "blog.index") {
      expectTypeOf(page.kind).toEqualTypeOf<"view">();
      expectTypeOf(page.props.posts).toEqualTypeOf<({ url: string; date: string } | null)[]>();
    }
    expectTypeOf(usePage().value.pageData).toEqualTypeOf<PageData>();
  }
  void read;
});

test("the layout props of a theme are those every layout shares, with the place of a chat", () => {
  const open = shallowRef(false);
  const Panel = defineComponent(() => () => h("aside"));
  const theme = (layoutProps: Theme["layoutProps"]) => ({ layoutProps }) satisfies Theme;
  theme(() => ({ links: [{ text: "Blog", url: "/blog" }], colorModeSwitch: {} }));
  theme(() => () => ({
    aiChat: { open: open.value, onOpenChange: (value) => void (open.value = value), panel: Panel },
  }));
  theme(() =>
    shallowRef({
      aiChat: { open: false, onOpenChange: () => {}, panel: () => h(Panel), trigger: true },
    }),
  );
  // The props of the themes merge key by key, so a theme gives part of a chat, like its panel, as `ai.md` shows.
  defineTheme({
    extends: defaultTheme,
    layoutProps: () => ({ aiChat: { panel: () => h(Panel) } }),
  });
  void ({ layoutProps: () => ({ aiChat: { panel: Panel } }) } satisfies PluginTheme);
  // @ts-expect-error: the switch of the color mode is `colorModeSwitch` in what a site writes
  theme(() => ({ themeSwitch: {} }));
  // @ts-expect-error: an unknown key
  theme(() => ({ sidebarr: {} }));
  // @ts-expect-error: a chat opens with a boolean
  theme(() => ({ aiChat: { open: "yes" } }));
  // @ts-expect-error: a panel is a component or a text
  void ({ layoutProps: () => ({ aiChat: { panel: 1 } }) } satisfies PluginTheme);
  // A theme's props never become JSON, so a link of the navbar can be a component, as `theme.md` shows.
  defineTheme({
    extends: defaultTheme,
    layoutProps: () => ({
      links: [
        { type: "custom", children: Panel },
        { text: "A", url: "/a" },
      ],
    }),
  });

  type Given = Exclude<ReturnType<NonNullable<Theme["layoutProps"]>>, Function | Ref>;
  expectTypeOf<NonNullable<Given["aiChat"]>>().toEqualTypeOf<Partial<AIChatOptions>>();
});

test("the composables of the app return refs, and the route is reactive like Vue Router's", () => {
  function read() {
    const route = useRoute();
    expectTypeOf(route).toEqualTypeOf<Readonly<Route>>();
    expectTypeOf(route.params).toEqualTypeOf<Record<string, string | string[]>>();
    // @ts-expect-error: a route is read, not written
    route.path = "/";

    const router = useRouter();
    expectTypeOf(router.currentRoute.value).toEqualTypeOf<Route>();
    router.beforeEach((to, from) => {
      expectTypeOf(to).toEqualTypeOf<Route>();
      // The page the app starts at has no `from`.
      expectTypeOf(from).toEqualTypeOf<Route | undefined>();
      return to.path === "/old" ? "/new" : undefined;
    });
    // @ts-expect-error: a hook returns `false`, a path or nothing
    router.beforeEach(() => () => {});
    router.afterEach((to, from) => void [to.path, from?.path]);
    // @ts-expect-error: the app starts the router
    void router.start;
    // @ts-expect-error: `route` is `currentRoute`
    void router.route;

    const { name, description, lang, dir, localizePath } = useSite();
    expectTypeOf(name.value).toEqualTypeOf<string | undefined>();
    expectTypeOf(description.value).toEqualTypeOf<string | undefined>();
    expectTypeOf(lang.value).toEqualTypeOf<string>();
    expectTypeOf(dir.value).toEqualTypeOf<"ltr" | "rtl">();
    expectTypeOf(localizePath(lang.value, "/guide")).toEqualTypeOf<string>();
    const tree = usePageTree().value;
    expectTypeOf(tree).toEqualTypeOf<PageTree.Root>();

    expectTypeOf(flattenTree(tree.children)).toEqualTypeOf<PageTree.Item[]>();
    expectTypeOf(
      visit(tree, (node) => (node.type === "folder" ? "skip" : undefined)),
    ).toEqualTypeOf<PageTree.Root>();
    expectTypeOf(findProjection).parameters.toEqualTypeOf<
      [PageTree.Folder, PageTree.Folder, PageTree.Item]
    >();
    expectTypeOf(findProjection).returns.toEqualTypeOf<PageTree.Item | undefined>();

    const { preference, isDark } = useColorMode();
    expectTypeOf(preference.value).toEqualTypeOf<ColorModePreference | undefined>();
    preference.value = "dark";
    // @ts-expect-error: a color mode or the system's
    preference.value = "sepia";
    expectTypeOf(isDark.value).toEqualTypeOf<boolean | undefined>();
    // @ts-expect-error: whether the page is dark follows the preference
    isDark.value = true;

    expectTypeOf(useDataRoute<string[]>("/api/list.json")).toEqualTypeOf<
      Readonly<Ref<string[] | undefined>>
    >();
    expectTypeOf(useDataRoute(() => "/api/list.json")).toEqualTypeOf<Readonly<Ref<unknown>>>();
    // @ts-expect-error: the value is the data route's
    useDataRoute("/api/list.json").value = 1;
    expectTypeOf(addBasePath("/logo.png")).toEqualTypeOf<string>();
  }
  void read;

  // A data route reads with `load`, since `data` is the page data of a page route.
  createSite(docs).plugins({
    name: "data",
    routes({ createApi, createDataRoute }) {
      createDataRoute({ path: "/a.json", load: ({ params }) => params, shared: true });
      // @ts-expect-error: `load`, not `data`
      createDataRoute({ path: "/b.json", data: () => 1 });
      // @ts-expect-error: a data route has no handler
      createDataRoute({ path: "/c.json", load: () => 1, GET: () => new Response() });
      // @ts-expect-error: an API route has handlers, a data route `load`
      createApi({ path: "/d.json", load: () => 1 });
      // @ts-expect-error: and `shared` is of data routes
      createApi({ path: "/e.json", shared: true, GET: () => new Response() });
    },
  });

  // @ts-expect-error: internal
  void client.useAppState;
  // @ts-expect-error: what compiled Markdown calls
  void client.useMDXComponents;
  // @ts-expect-error: internal
  void client.createRouter;
  // @ts-expect-error: the layout props of the app are `layoutProps` of the theme
  void client.provideLayoutProps;
});

test("the params of a route are typed by its pattern", () => {
  const PREFIX: string = "/files";
  const runtime: string = "/anything";
  createSite(docs).plugins({
    name: "params",
    routes({ createApi, createDataRoute, createView }) {
      createApi({
        path: "/[...path].txt",
        render: "static",
        staticParams: [{ path: [] }, { path: ["a", "b"] }],
        page: (params) => `/${params.path.join("/")}`,
        GET: (_request, { params }) => {
          expectTypeOf(params).toEqualTypeOf<{ path: string[] }>();
          return new Response();
        },
      });
      createDataRoute({
        path: "/packages/[pkg]-v[version].json",
        staticParams: async () => [{ pkg: "vue", version: "3" }],
        load: ({ params }) =>
          expectTypeOf(params).toEqualTypeOf<{ pkg: string; version: string }>(),
      });
      createView({
        path: "/blog/[tag]",
        staticParams: [{ tag: "news" }],
        data: ({ params }) => ({ title: params.tag }),
        view: ({ params }) => {
          expectTypeOf(params).toEqualTypeOf<{ tag: string }>();
          return undefined;
        },
      });
      // A part of the path built at runtime has no params, and the rest of the pattern keeps its own.
      createApi({
        path: `${PREFIX}/[page]/[...file]`,
        GET: (_request, { params }) => {
          expectTypeOf(params).toEqualTypeOf<{ page: string; file: string[] }>();
          return new Response();
        },
      });
      // A path built at runtime has any params, of either form.
      createApi({
        path: runtime,
        GET: (_request, { params }) => {
          expectTypeOf(params).toEqualTypeOf<Record<string, string | string[]>>();
          return new Response();
        },
      });

      // @ts-expect-error: `[tag]` is text
      createView({ path: "/blog/[tag]", staticParams: [{ tag: ["news"] }], view: () => undefined });
      createApi({
        path: "/[...path].txt",
        // @ts-expect-error: `[...path]` is a list
        staticParams: [{ path: "a" }],
        GET: () => new Response(),
      });
      // @ts-expect-error: an entry has a value for each param
      createApi({ path: "/[a]/[b]", staticParams: [{ a: "1" }], GET: () => new Response() });
      // @ts-expect-error: and none for another
      createDataRoute({ path: "/[a].json", staticParams: [{ a: "1", b: "2" }], load: () => 1 });
      // @ts-expect-error: an unknown param
      createApi({ path: "/[a]", GET: (_request, { params }) => new Response(params.b) });
      // @ts-expect-error: and in `page`
      createApi({ path: "/[a]", page: (params) => params.b, GET: () => new Response() });
    },
  });

  // A custom page has the params of its path, which `vuesho/type-check` gives `definePage()` and `usePage()`.
  void (() => {
    definePage<never, "/blog/[slug]">({
      staticParams: [{ slug: "a" }],
      data: ({ params }) => ({ title: params.slug }),
    });
    // @ts-expect-error: an unknown param
    definePage<never, "/blog/[slug]">({ data: ({ params }) => ({ title: params.tag }) });
    definePage<typeof app, "/docs/[...path]">({
      lang: "en",
      props: ({ params }) => ({ path: params.path.join("/") }),
    });
  });
  function read() {
    const page = usePage<typeof app, "/docs/[...path]">().value;
    if (page.kind === "custom") {
      expectTypeOf(page.params).toEqualTypeOf<{ path: string[] }>();
      expectTypeOf(page.route).toEqualTypeOf<"/docs/[...path]">();
    }
    const any = usePage<never, "/blog/[slug]">().value;
    // @ts-expect-error: an unknown param
    if (any.kind === "custom") void any.params.tag;
  }
  void read;
});

test("a content page names the layout that renders it with `layout`", () => {
  const notes: Source<{
    pageData: { title: string; layout?: "wide" | "landing" | "docs" };
    metaData: {};
  }> = { files: [] };
  const withLayouts = createSite({ docs, notes }).config({});
  const Wide = defineComponent({
    props: {
      page: { type: Object as PropType<PageOf<typeof withLayouts, "notes">>, required: true },
    },
    setup: () => () => null,
  });
  const OfDocs = defineComponent({
    props: {
      page: { type: Object as PropType<PageOf<typeof withLayouts, "docs">>, required: true },
    },
    setup: () => () => null,
  });
  defineTheme<typeof withLayouts>({
    extends: defaultTheme,
    layouts: { wide: Wide, landing: DocsLayout, notes: Wide },
  });
  // @ts-expect-error: not a layout of the content
  defineTheme<typeof withLayouts>({ extends: defaultTheme, layouts: { blank: Wide } });
  // @ts-expect-error: the pages of `notes` have the layout, not those of `docs`
  defineTheme<typeof withLayouts>({ extends: defaultTheme, layouts: { wide: OfDocs } });
  defineTheme<typeof withLayouts>({ extends: defaultTheme, layouts: { docs: DocsLayout } });
  // @ts-expect-error: so a layout for the pages of `docs` alone doesn't fit
  defineTheme<typeof withLayouts>({ extends: defaultTheme, layouts: { docs: OfDocs } });

  // With the built-in schema, `layout` is any string, so any name is a key.
  function builtIn() {
    const site = createSite(collections().docs.toSource()).config({});
    defineTheme<typeof site>({ extends: defaultTheme, layouts: { landing: DocsLayout } });
  }
  void builtIn;
});

test("the declarations change a site's `hast` and Shiki only with what Vuesho declares", () => {
  // The program holds only the file, as a site's would. The package's own program imports the declarations of
  // `fumadocs-core/source`, whose augmentations add the nodes of MDX to `hast`.
  expect(diagnosticsOf("../fixtures/declarations/augmentations.ts")).toEqual([]);
});

test("a theme that extends the default theme has the slots of its docs layout", () => {
  // The program holds only the theme, as a site's would. The package's own program imports `vuesho/layouts/docs`
  // elsewhere, which declares the slots.
  expect(diagnosticsOf("../fixtures/declarations/default-theme.ts")).toEqual([]);
});

test("the `nitro` key of a Vite config type-checks with `vuesho/vite` alone", () => {
  // The program holds only the config, as a site's would. The package's own program imports `nitro/vite` elsewhere,
  // which would hide a missing type.
  expect(diagnosticsOf("../fixtures/vite-config/vite.config.ts")).toEqual([]);
});

/** The errors of a program that holds only the file `name` of the fixtures, without the types of Node. */
function diagnosticsOf(name: string): string[] {
  const file = fileURLToPath(new URL(name, import.meta.url));
  const program = ts.createProgram([file], {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: [],
  });
  return ts
    .getPreEmitDiagnostics(program)
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
}
