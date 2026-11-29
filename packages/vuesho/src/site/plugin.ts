import type { ShikiTransformer } from "@shikijs/types";
import type { NitroConfig } from "nitro/types";
import type { PluginOption as VitePluginOption } from "vite";
import type { StandardSchemaV1 } from "../content/schema";
import type { Texts } from "../i18n/i18n";
import type { LocalPattern, RemotePattern } from "../image/patterns";
import type { MarkdownItPlugin } from "../markdown/compile";
import type {
  ButtonItemType,
  IconItemType,
  LayoutTab as UILayoutTab,
  MainItemType,
  MenuItemType,
  NavOptions as UINavOptions,
} from "vuesho/ui/layouts/shared";
import type { ColorModeOptions } from "./color-mode";
import type { Context } from "./context";
import type { HeadTag } from "./head";
import type {
  Awaitable,
  ContentStorage,
  LoaderOptions,
  Meta,
  Page,
  PageBody,
  PageData,
  PageTreeTransformer,
  Renderable,
  RouteParams,
  StructuredData,
  TOCEntry,
  View,
} from "./types";

/** The types of a site, inferred from its content. */
export interface AppShape {
  page: Page;
  meta: Meta;
  /** The languages of `i18n`, or `string` without it. */
  lang: string;
  /** The source keys, or `undefined` with one source. */
  source: string | undefined;
}

export interface LangEnv<C extends AppShape = AppShape> {
  lang: C["lang"];
}

/** A content page with `page`, or a page of a page route with `route`, at `path` without the base path. */
export type PageEnv<C extends AppShape = AppShape> = LangEnv<C> &
  (
    | { page: C["page"]; route?: undefined; path: string }
    | { page?: undefined; route: PageRoute<C>; path: string }
  );

/** A page as `head` receives it: a page of `PageEnv`, with its page data. */
export type HeadEnv<C extends AppShape = AppShape> = PageEnv<C> & { pageData: PageData };

/**
 * The types a plugin declares: the props of its views and bodies by type, the keys of its texts, the frontmatter fields
 * it reads, and the page data fields its `transformPage` adds.
 */
export type PluginTypes = {
  /** The props for each view, by type. */
  views?: object;
  /** The props for each body, by type. */
  bodies?: object;
  /** The keys of the plugin's texts. */
  translations?: string;
  /** The frontmatter fields the plugin reads. */
  frontmatter?: object;
  /** The fields its `transformPage` adds to the page data. */
  pageData?: object;
};

// Distributes over a union of plugin types, so a union of plugins gives the union of their declarations.
export type Declared<T, K extends keyof PluginTypes> = T extends unknown
  ? K extends keyof T
    ? Exclude<T[K], undefined>
    : never
  : never;

type Intersect<U> = [U] extends [never]
  ? {}
  : (U extends unknown ? (u: U) => void : never) extends (u: infer I extends object) => void
    ? I
    : {};
type TypesOf<P> = P extends { readonly "~types"?: infer X } ? (P extends object ? X : {}) : {};

// An interface, so TypeScript caches it and prints it by name.
export interface MergedTypes<U> {
  views: Intersect<Declared<U, "views">>;
  bodies: Intersect<Declared<U, "bodies">>;
  translations: Declared<U, "translations">;
  frontmatter: Intersect<Declared<U, "frontmatter">>;
  pageData: Intersect<Declared<U, "pageData">>;
}

// A function of `.plugins()` stands for the plugins it creates. `FlatArray` flattens nested lists to a fixed depth,
// without a recursive type over the list, and the functions of a function unwrap to a fixed depth too.
type Created<E, Depth extends unknown[] = []> = Depth["length"] extends 4
  ? E
  : E extends (site: never) => infer R
    ? Created<FlatArray<[R], 20>, [...Depth, unknown]>
    : E;

// A `const` type parameter skips the excess property check of object literals, and TypeScript checks none on the object
// that a contextually typed arrow returns, so `.plugins()` finds unknown keys, like a misspelled hook, with this.
type UnknownKeys<E> =
  Created<E> extends infer U
    ? U extends readonly unknown[]
      ? never
      : U extends object
        ? Exclude<keyof U, keyof Plugin>
        : never
    : never;

export type PluginErrors<E> = [UnknownKeys<E>] extends [never]
  ? {}
  : { "unknown plugin keys": UnknownKeys<E> };

export type CollectTypes<P extends readonly unknown[]> =
  TypesOf<Created<FlatArray<P, 20>>> extends infer U ? MergedTypes<U> : never;

/** A handler of an API route of the pattern `P`. */
export type ApiHandler<P extends string = string> = (
  request: Request,
  env: { params: RouteParams<P> },
) => Awaitable<Response>;

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

/** `static` generates at build time, and `dynamic` renders on demand. */
export type RenderMode = "static" | "dynamic";

// The values of the params of each page by name, as the route reads them.
type StaticParams<P extends string> = RouteParams<P>[] | (() => Awaitable<RouteParams<P>[]>);

interface RouteOptions<P extends string> {
  /** The path without the base path. `[name]` matches text without `/`, and `[...name]` matches the rest. */
  path: P;
  /** The values of the params of a `static` route by name, one generated file each. */
  staticParams?: StaticParams<P>;
  /**
   * The path of the page the route is made from at `params`, so middleware guards both with one check. Without
   * `render`, the route renders the way its page does.
   */
  page?: (params: RouteParams<P>) => string | undefined;
}

/** An HTTP endpoint at the pattern `P`, with a handler per method. */
export type ApiRoute<P extends string = string> = RouteOptions<P> & {
  /** A `static` route is generated from its `GET` handler. @defaultValue "dynamic", or as its `page` renders */
  render?: RenderMode;
  /** Handles the methods that have no handler. */
  ALL?: ApiHandler<P>;
} & Partial<Record<HttpMethod, ApiHandler<P>>>;

/** A value the app reads with `useDataRoute(path)`, whose `undefined` is a 404. */
export interface DataRoute<P extends string = string> extends RouteOptions<P> {
  /** @defaultValue "static", or as its `page` renders */
  render?: RenderMode;
  /** Returns the value at `params`. Only a route rendering on demand receives `request`. */
  load(env: { params: RouteParams<P>; request?: Request }): Awaitable<unknown>;
  /** The value is the same on every page, so the browser fetches it once. */
  shared?: boolean;
}

export interface PageRouteEnv<Lang extends string = string, P extends string = string> {
  params: RouteParams<P>;
  lang: Lang;
  /** The request of a page rendered on demand. */
  request?: Request;
}

// A method, so TypeScript checks its parameter bivariantly, and a route for any site fits one with narrower languages.
type RouteFunction<Lang extends string, P extends string, R> = {
  fn(env: PageRouteEnv<Lang, P>): Awaitable<R>;
}["fn"];

/** The options of the pages of a route of the pattern `P`. */
export interface PageRouteOptions<Lang extends string = string, P extends string = string> {
  /**
   * Whether the build generates the route, or a server renders it on request.
   *
   * @defaultValue "static" without params or with `staticParams`, "dynamic" otherwise
   */
  render?: RenderMode;
  /** The values of the params of the pages generated at build time, like `{ path: ["a", "b"] }` for `[...path]`. */
  staticParams?: StaticParams<P>;
  /** The page data for its pages, or a function of the page. `undefined` makes it a 404. */
  data?: Partial<PageData> | RouteFunction<Lang, P, Partial<PageData> | undefined>;
  /** A page's text as Markdown, without its title and description. */
  markdown?: RouteFunction<Lang, P, string>;
  /** The content pages whose content a page shows, under keys you choose, each a component in `page.contentOf`. */
  contentOf?: RouteFunction<Lang, P, Readonly<Record<string, Page>>>;
}

/**
 * The options of `definePage()` in a custom page, a `.vue` file of `src/pages` whose path as a route is `P`. Its
 * Markdown is the Markdown form of its component.
 */
export interface CustomPageOptions<
  Lang extends string = string,
  P extends string = string,
> extends Omit<PageRouteOptions<Lang, P>, "markdown"> {
  /** The page's only language, or `false` for its path as written. @defaultValue every language */
  lang?: Lang | false;
  /** The props for the page's component, or a function of the page. `undefined` makes it a 404. */
  props?: Record<string, unknown> | RouteFunction<Lang, P, object | undefined>;
}

/** A view of a plugin at the pattern `P`, which the theme renders with its component of `views` named `type`. */
export interface ViewRoute<
  V = any,
  Lang extends string = string,
  P extends string = string,
> extends PageRouteOptions<Lang, P> {
  /** The path without the base path or the language prefix. The site adds the prefix unless `lang` is `false`. */
  path: P;
  /** Returns the page at `params` in `lang`, or none for a 404. */
  view(env: PageRouteEnv<Lang, P>): Awaitable<View<V> | undefined>;
}

/** A route of pages outside the content: a view, a custom page, or the not found page of a language. */
export interface PageRoute<C extends AppShape = AppShape> {
  /** The pattern, with the language prefix and without the base path. */
  readonly path: string;
  /** The route's language. */
  readonly lang: C["lang"];
  /** Whether the build generates the route, or a server renders it on request. */
  readonly render: RenderMode;
  /** The pages it lists: its path when it has no params, or a page per `staticParams` entry. */
  readonly pages: readonly {
    readonly path: string;
    readonly params: Readonly<RouteParams>;
    /** The page in every language it exists in, itself included. */
    readonly translations: readonly { readonly lang: C["lang"]; readonly path: string }[];
  }[];
  /** The page data before the route's `data` function and `transformPage`. */
  readonly data: Readonly<Partial<PageData>>;
  /** Whether its pages have Markdown. */
  readonly markdown: boolean;
}

/** The functions plugins create routes with, typed by the views `V` they declare. */
export interface RouteFns<C extends AppShape = AppShape, V = any> {
  createApi<P extends string>(route: ApiRoute<P>): void;
  createDataRoute<P extends string>(route: DataRoute<P>): void;
  /** Creates a page in `lang`, in each language the hook covers, or with `lang: false` at its path as written. */
  createView<P extends string>(
    route: ViewRoute<V, C["lang"], P> & { lang?: C["lang"] | false },
  ): void;
}

/** A file of the public output of a build. */
export interface BuildFile {
  /** The URL without the base path, like `/docs/intro`. */
  path: string;
  /** The file in the output, like `docs/intro/index.html`. */
  file: string;
  /** Reads the file as UTF-8 text. */
  text(): Promise<string>;
  /** Reads the file's raw bytes. */
  bytes(): Promise<Uint8Array>;
}

/** The complete output of a build. */
export interface BuildOutput {
  /** Writes a file to the output. It fails at a path the output already serves or the route rules exclude. */
  emitFile: (path: string, content: string | Uint8Array) => Promise<void>;
  /** Every file in the output, including those that earlier `build` hooks emitted. */
  files: readonly BuildFile[];
  /** The `href` of each `<a>` and `<area>` in the generated pages, with its page's path. */
  links: readonly { href: string; fromPathname: string }[];
  /** Serves `alternate` instead of `file` to a request whose `header` matches `value`, a regular expression. */
  negotiate: (
    file: BuildFile,
    alternate: BuildFile,
    when: { header: string; value: string },
  ) => void;
}

/**
 * The hooks that render the pages of a source: a plugin returns `undefined` for a page it doesn't own, and the latest
 * plugin that gives a result answers. `B` are the props of its bodies by type, and `D` the fields of the page data it
 * declares.
 */
export interface ContentHooks<C extends AppShape = AppShape, B = any> {
  /** The page's content. Without it, the page renders from its data. */
  getPageBody?: (this: Context<C>, page: C["page"]) => Awaitable<PageBody<B> | undefined>;
  /** The page's table of contents. */
  getPageToc?: (this: Context<C>, page: C["page"]) => Awaitable<TOCEntry[] | undefined>;
  /** The page's text as Markdown, which goes under the title and description that `getPageMarkdown()` adds. */
  getPageText?: (this: Context<C>, page: C["page"]) => Awaitable<string | undefined>;
  /** The headings and the text under each, for search. */
  getPageStructuredData?: (
    this: Context<C>,
    page: C["page"],
  ) => Awaitable<StructuredData | undefined>;
  /** When the page last changed, for its page data, the sitemap and feeds. */
  getPageLastModified?: (this: Context<C>, page: C["page"]) => Awaitable<Date | undefined>;
  /** When the page was written, for feeds and blogs. */
  getPageCreatedAt?: (this: Context<C>, page: C["page"]) => Awaitable<Date | undefined>;
}

/** The files the loader reads, typed by the pages and meta files of a site. */
export type StorageOf<C extends AppShape> = ContentStorage<C["page"], C["meta"]>;

// The layout props of the UI as they reach the browser as JSON: an icon, which the server renders to HTML, and a text.
type AsJson<T> = {
  [K in keyof T]: K extends "icon"
    ? Renderable
    : K extends "text" | "title" | "description"
      ? string
      : T[K];
};

/** A link of the navbar, whose icon the server renders to HTML. An icon link needs a `label`. */
export type LinkItem =
  | AsJson<MainItemType>
  | AsJson<IconItemType>
  | AsJson<ButtonItemType>
  | (AsJson<Omit<MenuItemType, "items">> & { items: AsJson<MainItemType>[] });

export interface NavOptions extends Omit<UINavOptions, "children" | "title" | "url"> {
  /** Text, or a node like a logo, which the server renders to HTML. @defaultValue `site.name` */
  title?: Renderable;
  /** The URL the navbar title links to. @defaultValue the home page of the language */
  url?: string;
}

/** A tab of the sidebar. */
type LayoutTab = AsJson<Omit<UILayoutTab, "props" | "$folder" | "urls">>;

/** The props every docs layout takes, which reach the browser as JSON. */
export interface LayoutProps {
  /** The navbar. */
  nav?: NavOptions;
  /** The navbar's links. */
  links?: LinkItem[];
  /** The repository URL, which the navbar links to. @defaultValue the one of `site.git` on GitHub */
  githubUrl?: string;
  /** The color mode switch, which a `fixed` color mode hides. */
  colorModeSwitch?: { enabled?: boolean; mode?: "light-dark" | "light-dark-system" };
  /** Whether the layout shows the search trigger buttons. */
  searchToggle?: {
    enabled?: boolean;
    sm?: { hideIfDisabled?: boolean };
    full?: { hideIfDisabled?: boolean };
  };
  /** The sidebar's tabs, or `false` for none. @defaultValue the root folders of the page tree */
  tabs?: LayoutTab[] | false;
}

/** The props of the root component in a language. */
export interface RootProps {
  /** The color mode, under `ui.colorMode` of the config key by key. */
  colorMode?: ColorModeOptions;
  /** The options of the search dialog. */
  search?: {
    /** The links the dialog shows before a query, as `[name, href]`. */
    links?: [name: string, href: string][];
    /**
     * The keys that open the dialog, pressed together, each with how it shows: a modifier, like `Shift` or `Control`, or
     * the `key` of a keyboard event as the modifiers type it, like `?` with `Shift`.
     * @defaultValue `[{ key: ["Meta", "Control"], display: { mac: "⌘", other: "Ctrl" } }, { key: "k", display: "K" }]`
     */
    hotKey?: [HotKey, ...HotKey[]];
    /** Load the dialog once the page is idle. @defaultValue true */
    preload?: boolean;
    /** The props of the dialog by name, which the dialog of the search plugin declares, like `tags`. */
    options?: Record<string, unknown>;
  };
  /** The image optimizer, which `Image` of `vuesho/client` builds the `srcset` of an image with. */
  image?: ImageOptimizer;
}

/** A key of the hot key of the search dialog, and how it shows. */
interface HotKey {
  /** The key, or a list of keys any of which matches, like `["Meta", "Control"]`. */
  key: string | [string, ...string[]];
  /**
   * How it shows: a text, or a text for Apple's systems, `mac`, and one for the others, `other`, which shows once the
   * page is mounted on Windows, Linux or Android.
   */
  display: string | { mac: string; other: string };
}

/** An image optimizer, which serves an image at a width and quality from its URL. */
export interface ImageOptimizer {
  /** The URL for `{src}` at `{width}` and `{quality}`, like `"/_vercel/image?url={src}&w={width}&q={quality}"`. */
  url: string;
  /** The screen widths an image fills, ascending. */
  deviceSizes: number[];
  /** The widths it serves below `deviceSizes`, ascending. @defaultValue any width */
  imageSizes?: number[];
  /** The qualities it serves, from 1 to 100. @defaultValue any quality */
  qualities?: number[];
  /** Whether it optimizes SVG images. */
  dangerouslyAllowSVG?: boolean;
  /** The remote images it optimizes. A generated page with any other fails the build. */
  remotePatterns?: RemotePattern[];
  /** The site's images it optimizes. A generated page with any other fails the build. @defaultValue all */
  localPatterns?: LocalPattern[];
}

/** The Markdown syntax and the code transformers a plugin gives every page of Markdown. */
export interface MarkdownExtension {
  /** Plugins of markdown-it, before the site's own. */
  markdownItPlugins?: MarkdownItPlugin[];
  /** Shiki transformers of every code block, before the site's own. */
  highlight?: { transformers?: ShikiTransformer[] };
}

// Hooks are properties, so TypeScript checks them contravariantly, and a plugin for any site fits every site.
/** A plugin of Vuesho: an object of hooks, whose `this` is the {@link Context} of the site. */
export interface Plugin<
  in C extends AppShape = AppShape,
  T extends PluginTypes = {},
> extends ContentHooks<C, Declared<T, "bodies">> {
  readonly "~types"?: T;
  /** The name that errors and warnings give the plugin, like `acme:releases`. */
  name: string;
  /** The module of the plugin's theme: a package export, or a path from the project root. */
  theme?: string;
  /** The Tailwind CSS stylesheet of the plugin's UI: a package export or a path. */
  stylesheet?: string;
  /**
   * The components that pages use by name, each the export of that name of a module: a package export, or a path from
   * the project root that starts with `/`, like `{ Badge: "acme/components" }`. A lowercase name, like `blockquote`,
   * replaces the element Markdown writes. A later plugin's component of a name wins, and the site's folder
   * `src/components/content/` wins over the plugins.
   */
  components?: Readonly<Record<string, string>>;
  /**
   * Options of Nitro, under the site's, where lists of plugins join and a later plugin's other option wins: the files the
   * server copies, the route rules, which join those of the Vite config when the dev server or the build starts, and the
   * options of the Vercel and Netlify presets.
   */
  nitro?: Pick<NitroConfig, "traceDeps" | "routeRules" | "vercel" | "netlify">;
  /** The texts of the plugin's UI by language tag, or `"*"` for every language. */
  translations?: Readonly<Record<string, Texts<KeysOf<T>>> & { "*"?: Texts<KeysOf<T>> }>;
  /** The Markdown syntax and code transformers of every page of Markdown, called once. */
  markdown?: () => Awaitable<MarkdownExtension>;
  /**
   * Vite plugins for the modules of the site, like a transform of a call the plugin reads in the build, called once.
   * Vite creates them in each environment once it starts, so they have the hooks of an environment, like `transform`,
   * and not `config` or `configResolved`.
   */
  vitePlugins?: () => Awaitable<VitePluginOption>;
  /**
   * The fields of the page data that rules of markdown-it give in `env.pageData`, which then join the page data of each
   * page of Markdown. A site whose plugins name some reads the Markdown of a page wherever it reads its page data.
   */
  pageData?: readonly PageDataKeys<T>[];
  /**
   * The frontmatter fields the plugin reads, with their schemas, which join the data of every source. A later plugin's
   * field wins, and a field of the source's own schema wins over the plugins'.
   */
  frontmatter?: FrontmatterSchemas<T>;
  /** Runs before the loader is created. */
  init?: (this: Context<C>) => Awaitable<void>;
  /**
   * Returns the loader options the plugin changes. Plugins run in order, each on the options the one before returned, so
   * a later plugin's option wins, and the site's own options win over them.
   */
  configureLoader?: (
    this: Context<C>,
    input: Readonly<Partial<LoaderOptions>>,
  ) => Awaitable<Partial<LoaderOptions> | undefined>;
  /** Changes the files of each language before the loader builds the page tree. */
  transformStorage?: (context: { storage: StorageOf<C> }) => void;
  /** Changes the nodes of the page tree, after `pageTree.transformers` of the site. */
  transformPageTree?: PageTreeTransformer<StorageOf<C>>;
  /** Runs after the loader is created. */
  configure?: (this: Context<C>) => Awaitable<void>;
  /** Creates the routes and pages of the plugin. */
  routes?: (this: Context<C>, fns: RouteFns<C, Declared<T, "views">>) => Awaitable<void>;
  /** Creates routes from the page routes of a language, once every plugin created its own. */
  deriveRoutes?: (
    this: Context<C>,
    fns: RouteFns<C, Declared<T, "views">>,
    env: LangEnv<C> & { routes: readonly PageRoute<C>[] },
  ) => Awaitable<void>;
  /**
   * Returns the page data fields the plugin changes, `undefined` to unset one. Plugins run in order, each on the data
   * the one before returned, so a later plugin's field wins.
   */
  transformPage?: (
    this: Context<C>,
    data: Readonly<PageData>,
    env: PageEnv<C>,
  ) => Awaitable<Partial<PageData & Own<T, "pageData">> | undefined>;
  /**
   * Changes the Markdown of a page, which `<page>.md`, `llms-full.txt` and agents read. Plugins run in order, each on
   * the Markdown the one before returned, and `undefined` keeps it. `text` is the text of the page, without the title
   * and the description that the Markdown starts with.
   */
  transformPageMarkdown?: (
    this: Context<C>,
    markdown: string,
    env: HeadEnv<C> & { text: string | undefined },
  ) => Awaitable<string | undefined>;
  /**
   * The tags of the `<head>` of a page, whose `href` and `src` paths of the site get the base path. A later plugin's tag
   * wins over one with the same key, like `title`.
   */
  head?: (this: Context<C>, env: HeadEnv<C>) => Awaitable<HeadTag[] | undefined>;
  /**
   * The props of the layouts in a language, like the links of the navbar, where lists join and a later plugin's field
   * wins.
   */
  layoutProps?: (this: Context<C>, env: LangEnv<C>) => Awaitable<LayoutProps | undefined>;
  /** The props of the root component in a language, where a later plugin's field wins. */
  rootProps?: (this: Context<C>, env: LangEnv<C>) => Awaitable<RootProps | undefined>;
  /** Handles every request first, before the routes and the pages. */
  middleware?: {
    /**
     * Answers a request: `next()` continues, `next(path)` serves another path, and `next(request)` continues with
     * another request, like one with more headers.
     */
    handle: (
      this: Context<C>,
      request: Request,
      next: (rewrite?: string | Request) => Promise<Response>,
      /** `page` is the path of the page the request is for, also for a route made from a page. */
      env: { page: string },
    ) => Promise<Response>;
    /** The request headers that its responses vary on, like `Accept`, which a cache keys them by. */
    varies?: readonly string[];
  };
  /** Runs once after the site is built, with its output complete; throw to fail the build. */
  build?: (this: Context<C>, output: BuildOutput) => Awaitable<void>;
  /**
   * The files that a built server reads by path, from the folder the site runs in, like a document that a source loads
   * when the server starts: the build copies them into the server's output. A folder that the server lists is named too,
   * so the output has it even when it holds no file; its files are named one by one. Called once the build has
   * generated the pages, so the files the site read for them are known.
   */
  serverFiles?: (this: Context<C>) => Awaitable<readonly string[]>;
}

// What a plugin declares under `K`, or nothing, also for a plugin of any types.
type Own<T, K extends "frontmatter" | "pageData"> = [Declared<T, K>] extends [never]
  ? {}
  : 0 extends 1 & Declared<T, K>
    ? {}
    : Declared<T, K>;

// A plugin that declares its frontmatter fields gives a schema of each, and another plugin any fields.
type FrontmatterSchemas<T> = [Declared<T, "frontmatter">] extends [never]
  ? Readonly<Record<string, StandardSchemaV1>>
  : {
      readonly [K in keyof Declared<T, "frontmatter">]-?: StandardSchemaV1<
        unknown,
        Exclude<Declared<T, "frontmatter">[K], undefined>
      >;
    };

// A plugin that declares no keys of texts may still give texts, which then type none of the site's texts.
type KeysOf<T extends PluginTypes> = [Declared<T, "translations">] extends [never]
  ? string
  : Declared<T, "translations">;

// A plugin that declares its page data names fields of it, and another plugin any fields.
type PageDataKeys<T> = [Declared<T, "pageData">] extends [never]
  ? string
  : keyof Declared<T, "pageData"> & string;

/**
 * A plugin of `.plugins()`, where nested lists flatten, falsy values are left out, and a function creates plugins from
 * the sources of the site, once each time the server starts and once in the build.
 */
export type PluginOption<P extends Pick<Plugin, "name"> = Plugin, C extends AppShape = AppShape> =
  | P
  | false
  | undefined
  | null
  | readonly PluginOption<P, C>[]
  | ((site: Pick<Context<C>, "getSources">) => PluginOption<P, C>);

export type AnyPlugin = Plugin<AppShape, any>;

/** The plugins of `.plugins()`, with those that its functions create from `site`. */
export function flatten(
  options: readonly PluginOption<AnyPlugin>[],
  site: Pick<Context, "getSources">,
  out: AnyPlugin[] = [],
): AnyPlugin[] {
  for (const option of options) {
    if (Array.isArray(option)) flatten(option, site, out);
    else if (typeof option === "function") flatten([option(site)], site, out);
    else if (option) out.push(option as AnyPlugin);
  }
  return out;
}

/** A plugin as the build read it for the app, which the plugin of the server must match. */
export interface BuiltPlugin {
  plugin: string;
  /** The module of its theme. */
  module?: string;
  /** The fields of the page data it names, which the build compiles pages of Markdown with. */
  pageData?: readonly string[];
  /** The keys of its frontmatter fields, which the build validates the pages of collections with. */
  frontmatter?: readonly string[];
}

/** What the build reads of a plugin for the app, which the server compares with its own plugins. */
export function toBuiltPlugin({
  name,
  theme,
  pageData = [],
  frontmatter = {},
}: AnyPlugin): BuiltPlugin {
  const keys = Object.keys(frontmatter);
  return {
    plugin: name,
    ...(theme !== undefined && { module: theme }),
    ...(pageData.length > 0 && { pageData }),
    ...(keys.length > 0 && { frontmatter: keys }),
  };
}
