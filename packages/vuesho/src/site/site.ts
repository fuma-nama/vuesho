import type { Component } from "vue";
import type { I18nConfig } from "../i18n/index";
import type { Texts, UIKey } from "../i18n/i18n";
import type { MarkdownOptions } from "../markdown/compile";
import type { ColorModeOptions } from "./color-mode";
import type { Context } from "./context";
import type { HeadTag } from "./head";
import type {
  AnyPlugin,
  AppShape,
  CollectTypes,
  Declared,
  HeadEnv,
  LangEnv,
  LayoutProps,
  MergedTypes,
  Plugin,
  PluginErrors,
  PluginOption,
  PluginTypes,
} from "./plugin";
import type {
  Awaitable,
  ConfigOf,
  ContentStorage,
  Jsonify,
  LoaderOptions,
  Meta,
  Page,
  PageContent,
  RouteParams,
  SiteConfig,
  Source,
} from "./types";

/** One source, or sources by key, where each key is the `type` of its pages. */
export type ContentInput = Source | Record<string, Source>;

type PageOfInput<I extends ContentInput> =
  I extends Record<infer K extends string, Source>
    ? { [k in K]: Page<k, ConfigOf<I[k]>["pageData"]> }[K]
    : Page<undefined, ConfigOf<I>["pageData"]>;

type MetaOfInput<I extends ContentInput> =
  I extends Record<infer K extends string, Source>
    ? { [k in K]: Meta<k, ConfigOf<I[k]>["metaData"]> }[K]
    : Meta<undefined, ConfigOf<I>["metaData"]>;

export type InferAppShape<I extends ContentInput, Lang extends string | undefined> = {
  page: PageOfInput<I>;
  meta: MetaOfInput<I>;
  // A site without `i18n` has one language, `site.lang`.
  lang: Lang extends string ? Lang : string;
  source: I extends Record<infer K, Source> ? K : undefined;
};

/** The options of `createSite()`: the languages of the site and the options of the Fumadocs loader. */
export type ContentOptions<I extends ContentInput, Lang extends string | undefined> = LoaderOptions<
  ContentStorage<PageOfInput<NoInfer<I>>, MetaOfInput<NoInfer<I>>>
> & {
  /** The site's languages, each with its pages, page tree and URLs. */
  i18n?: [Lang] extends [undefined]
    ? undefined
    : [Lang] extends [string]
      ? I18nConfig<Lang>
      : I18nConfig | undefined;
};

export interface UIOptions<C extends AppShape, K extends string = string> {
  /** The props every layout shares, or a function of the language, which reach the browser as JSON. */
  layoutProps?:
    | LayoutProps
    | ((this: Context<C>, env: LangEnv<C>) => Awaitable<LayoutProps | undefined>);
  /** The color mode until the reader picks one, or always with `fixed: true`. */
  colorMode?: ColorModeOptions;
  /** The texts of the UI and of plugins by key, by language on a site with languages, over the language packs. */
  translations?: [string] extends [C["lang"]] ? Texts<K> : { [L in C["lang"]]?: Texts<K> };
}

/** The options of `.config()`, where `K` is the keys of the texts. */
export interface ConfigOptions<C extends AppShape = AppShape, K extends string = string> {
  site?: SiteConfig<C["lang"]>;
  /**
   * The `<head>` tags of every page, or a function of the page, which win over those of plugins by key. Their `href`
   * and `src` paths of the site get the base path.
   */
  head?: HeadTag[] | ((this: Context<C>, env: HeadEnv<C>) => Awaitable<HeadTag[] | undefined>);
  ui?: UIOptions<C, K>;
  /** How the Markdown of the site compiles, unless a collection has its own, whose `markdown` receives these. */
  markdown?: MarkdownOptions;
}

export interface SiteInput {
  readonly content: ContentInput;
  readonly options: ContentOptions<any, string | undefined>;
  readonly plugins: readonly PluginOption<AnyPlugin>[];
  readonly config: ConfigOptions;
}

/** What `vuesho.config` exports, whose type-only `~types` type helpers like `PageOf` read. */
export interface Site<C extends AppShape = AppShape, T extends PluginTypes = PluginTypes> {
  readonly "~types"?: { content: C; plugins: T };
  readonly "~site": SiteInput;
}

/** The site after `.plugins()`. */
export interface PluginsStage<C extends AppShape, T extends PluginTypes> extends Site<C, T> {
  config(config: ConfigOptions<C, UIKey | Declared<T, "translations">>): Site<C, T>;
}

/** The result of `createSite()`. */
export interface ContentStage<C extends AppShape> extends PluginsStage<C, MergedTypes<never>> {
  plugins<const P extends readonly PluginOption<Plugin<C, any>, C>[]>(
    this: PluginErrors<FlatArray<P, 20>>,
    ...plugins: P | readonly PluginOption<Plugin<C, any>, C>[]
  ): PluginsStage<C, CollectTypes<P>>;
}

/** Creates the site that `vuesho.config` exports: `createSite(content).plugins(...).config({...})`. */
export function createSite<
  I extends ContentInput,
  Lang extends string | undefined = undefined,
  C extends AppShape = InferAppShape<I, Lang>,
>(content: I, options?: ContentOptions<I, Lang>): ContentStage<C>;

export function createSite(
  content: ContentInput,
  options: SiteInput["options"] = {},
): ContentStage<AppShape> {
  const createPluginsStage = (plugins: SiteInput["plugins"]): PluginsStage<AppShape, any> => ({
    "~site": { content, options, plugins, config: {} },
    config: (config) => ({ "~site": { content, options, plugins, config } }),
  });
  return { ...createPluginsStage([]), plugins: (...plugins) => createPluginsStage(plugins) };
}

type ShapeOf<A extends Site<any, any>> = NonNullable<A["~types"]>["content"];
type PluginsOf<A extends Site<any, any>> = NonNullable<A["~types"]>["plugins"];

/** The page types of a site: its source keys and the names of its views. */
export type SitePageType<A extends Site<any, any>> = ShapeOf<A>["source"] | SiteViewName<A>;

/** The languages of a site, or `string` without `i18n`. */
export type SiteLang<A extends Site<any, any>> = ShapeOf<A>["lang"];

/** Types `this` in callbacks written in their own files: `SiteContext<typeof app>`. */
export type SiteContext<A extends Site<any, any>> = Context<ShapeOf<A>>;

/** The names of the views of a site's plugins. */
export type SiteViewName<A extends Site<any, any>> = keyof Declared<PluginsOf<A>, "views"> & string;

/** The props of the bodies a site's plugins give its pages, by type. */
export type SiteBodies<A extends Site<any, any>> = Declared<PluginsOf<A>, "bodies">;

// A page as the app gives it to a layout: without what only loading it reads, like its head, the build it is of, and the
// modules and sizes of its content, which `Content` renders with.
type Sent<K extends PageContent["kind"]> = Omit<
  Extract<PageContent, { kind: K }>,
  "head" | "build"
>;

/** A content page as the browser receives it, which a docs layout renders. */
export interface ContentPage extends Omit<
  Sent<"content">,
  "data" | "body" | "links" | "imageSizes"
> {
  /** The page file's data as JSON, with `icon` as HTML. */
  data: object;
  /** Renders the content, or nothing when the source gives none. */
  Content: Component;
}

/** A view as the browser receives it. */
export interface ViewPage extends Omit<Sent<"view">, "props" | "contentOf"> {
  props: object;
  /** The content pages of `contentOf`, each as a component. */
  contentOf: Record<string, Component>;
}

/** A custom page, a `.vue` file of `src/pages` whose path as a route is `P`, as the browser receives it. */
export interface CustomPage<P extends string = string> extends Omit<
  Sent<"custom">,
  "route" | "params" | "contentOf"
> {
  /** The file's path as a route, like `/blog/[slug]`. */
  route: P;
  /** The params of the route, like `{ slug: "hello" }`. */
  params: RouteParams<P>;
  /** The content pages of `contentOf`, each as a component. */
  contentOf: Record<string, Component>;
}

/** The not found page of a language. */
export type NotFoundPage = Sent<"not-found">;

/** The page that shows when a page fails to render, with the page data of the not found page. */
export interface ErrorPage extends Omit<NotFoundPage, "kind"> {
  kind: "error";
}

/** A view of type `K` as the browser receives it. */
export interface ViewPageOf<V, K extends keyof V> extends Omit<ViewPage, "type" | "props"> {
  type: K;
  props: Jsonify<V[K]>;
}

interface ContentPageOf<C extends AppShape, K extends C["source"]> extends ContentPage {
  type: K;
  data: Jsonify<Extract<C["page"], { type: K }>["data"]>;
}

type WithPageData<P, T extends MergedTypes<unknown>> = [keyof T["pageData"]] extends [never]
  ? P
  : P & { pageData: Jsonify<T["pageData"]> };

type WithFields<P, T extends MergedTypes<unknown>> = [keyof T["frontmatter"]] extends [never]
  ? P
  : P & { data: Jsonify<Partial<T["frontmatter"]>> };

/** What the browser receives for a page of type `K`, like `PageOf<typeof app, "docs">`. */
export type PageOf<A extends Site<any, any>, K extends SitePageType<A>> = WithPageData<
  K extends ShapeOf<A>["source"]
    ? WithFields<ContentPageOf<ShapeOf<A>, K>, PluginsOf<A>>
    : K extends SiteViewName<A>
      ? ViewPageOf<Declared<PluginsOf<A>, "views">, K>
      : never,
  PluginsOf<A>
>;

type LayoutOf<P> = P extends { data: { layout?: infer L } } ? Extract<L, string> : never;

/** The layouts a content page chooses with `layout`, from the types of `page.data`. */
export type LayoutName<A extends Site<any, any>> = LayoutOf<ShapeOf<A>["page"]>;

/** The source keys whose pages can have the layout `L`. */
export type LayoutSource<
  A extends Site<any, any>,
  L extends string,
> = ShapeOf<A>["page"] extends infer P
  ? P extends { type: infer K }
    ? L extends LayoutOf<P>
      ? K
      : never
    : never
  : never;
