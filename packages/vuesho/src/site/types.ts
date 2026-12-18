import type { Component, VNode } from "vue";
import type { I18nConfig } from "../i18n/index";
import type { ColorModePreference } from "./color-mode";
import type { HeadTag } from "./head";
import type { SentSize } from "../markdown/remote-sizes";

export type Awaitable<T> = T | Promise<T>;

type ParamOf<S extends string> = S extends `...${infer Name}`
  ? { [K in Name]: string[] }
  : { [K in S]: string };

type ParamsIn<P extends string> = P extends `${string}[${infer Param}]${infer Rest}`
  ? ParamOf<Param> & ParamsIn<Rest>
  : {};

/**
 * The values of the params of a route of the pattern `P` by name: the text of a `[name]` param, and the segments of a
 * `[...name]` param, like `["users", "create"]`, or `[]` where it matches none. A pattern typed `string` has any
 * params, and a part typed `string` of a pattern, like the prefix of `${string}/[tag]`, has none.
 */
// `NoInfer`, since a function that takes a route infers its pattern from `path`, never from the params it gives.
export type RouteParams<P extends string = string> =
  string extends NoInfer<P>
    ? Record<string, string | string[]>
    : { [K in keyof ParamsIn<NoInfer<P>>]: ParamsIn<NoInfer<P>>[K] };

export interface SiteConfig<Lang extends string = string> {
  /** Shown in the navbar and in page titles. */
  name?: string;
  /** An image shown before the name in the navbar, like `/logo.svg` of `public/`. */
  logo?: string;
  description?: string;
  /** The language tag, for `<html lang>`, `hreflang` and the text direction. @defaultValue "en" */
  lang?: string;
  /**
   * The site in each `i18n` language, by key, like `{ cn: { lang: "zh-CN", label: "中文" } }`. Another key is an external
   * language, on another site, which the language switch lists with its `label` and `link`, on a site without `i18n` too.
   */
  languages?: { [L in Lang]?: LanguageConfig } & { [key: string]: LanguageConfig | undefined };
  /** The deployed site's origin, like `https://docs.example.com`, for canonical links. */
  baseUrl?: string;
  /** The site's repository, which the navbar and each page's `githubUrl` link to. */
  git?: {
    /** The Git hosting provider. @defaultValue "github" */
    provider?: "github" | "gitlab" | "bitbucket";
    /** The URL of a self-hosted instance, like `https://git.example.com`. @defaultValue the public host */
    url?: string;
    /** The repository owner or organization name. */
    user: string;
    /** The repository name. */
    repo: string;
    /** The branch that source links use. @defaultValue "main" */
    branch?: string;
    /** The site's folder in the repository. */
    dir?: string;
  };
}

/** The site in one language, an entry of `site.languages`. */
export interface LanguageConfig {
  /** The language's name in the language switch. @defaultValue the `displayName` text, then the key */
  label?: string;
  /** The language tag, when the key isn't one. @defaultValue the key */
  lang?: string;
  /** The localized site name. @defaultValue `site.name` */
  name?: string;
  /** The localized site description. @defaultValue `site.description` */
  description?: string;
  /** Where the language switch leads: a path or another site. @defaultValue the page in this language */
  link?: string;
}

/** A part of a heading's title in the table of contents: a text, inline formatting, or a component with its props. */
export type TOCTitleNode =
  | string
  | { type: "code" | "em" | "strong" | "del"; children: TOCTitleNode[] }
  | { type: "component"; name: string; props: Record<string, string>; children: TOCTitleNode[] };

/** A heading in the table of contents of a page. */
export interface TOCEntry {
  /** The text of the heading, or its parts when it has inline formatting. */
  title: string | TOCTitleNode[];
  url: string;
  depth: number;
  /** The position of a step heading in its list of steps. */
  _step?: number;
}

export interface StructuredData {
  headings: { id: string; content: string }[];
  contents: { heading?: string; content: string; table?: string }[];
}

/** A text, a VNode or a component, which the server renders to HTML for the browser. */
export type Renderable = string | VNode | Component;

/** The data of a page of a source, which the loader reads. */
export interface SourcePageData {
  title?: string | undefined;
  description?: string | undefined;
  /** A name, which the loader's `icon` option turns into a node, or a component. */
  icon?: string | Component | undefined;
  /** The params of the pages of a dynamic file, like `[framework]/deploy.md`. */
  staticParams?: Record<string, string>[] | undefined;
}

/** The data of a meta file of a source, which the loader builds the folder of the page tree from. */
export interface MetaData {
  /** The folder's title in the page tree. */
  title?: string | undefined;
  /** A short description of the folder. */
  description?: string | undefined;
  /** An icon name or component shown next to the folder title. */
  icon?: string | Component | undefined;
  /** A root folder is a sidebar tab. A string names its kind. */
  root?: boolean | string | undefined;
  /** The order, separators, links and exclusions for the folder's items. */
  pages?: string[] | undefined;
  /** The folder's index page, by its file name in the folder, as Fumadocs reads it. */
  pagesIndex?: string | undefined;
  /** Whether the folder starts expanded in the sidebar. */
  defaultOpen?: boolean | undefined;
  /** Whether the folder can collapse in the sidebar. */
  collapsible?: boolean | undefined;
  /** The folder params of a dynamic folder. */
  staticParams?: Record<string, string>[] | undefined;
}

export interface SourceConfig {
  pageData: SourcePageData;
  metaData: MetaData;
}

interface FileBase {
  /** The path in the source, like `guide/install.md`, which sets a page's URL. */
  path: string;
  /** The file's absolute path on disk, when it comes from the file system. */
  absolutePath?: string;
  /** The file's language with `i18n`, or `$` for every language. @defaultValue read from the path */
  locale?: string;
}

/** A file of a content source: a page, or the meta file of a folder. */
export type SourceFile<Config extends SourceConfig = SourceConfig> =
  | (FileBase & {
      type: "page";
      /** Slugs that replace the ones from the path. */
      slugs?: string[];
      /** The page's data. The browser receives it as JSON, except fields with symbol keys. */
      data: Config["pageData"];
      /** The data of a dynamic file's page at `params`, with the props from `getPage(path, { props })`. */
      dataAt?(
        params: Record<string, string>,
        custom?: { props: Record<string, unknown>; data: Config["pageData"] },
      ): Config["pageData"];
    })
  | (FileBase & {
      type: "meta";
      data: Config["metaData"];
      /**
       * The data of the meta file of a dynamic folder at `params`. The site runs it when it reads the source, at the
       * params that the pages under the folder fill, so it can validate asynchronously.
       */
      dataAt?: (params: Record<string, string>) => Awaitable<Config["metaData"]>;
    });

interface SourceOptions {
  /** The folder of the files of the source, in the paths of the loader. */
  baseDir?: string;
  /** Runs when a loader of static sources takes the source. */
  configureStatic?: (options: { loader: LoaderOutput; source?: string }) => void;
  /** Runs once when a loader of dynamic sources takes the source. */
  configureDynamic?: (options: { loader: DynamicLoader; source?: string }) => void;
}

/** A source whose pages the build generates. */
export interface StaticSource<Config extends SourceConfig = SourceConfig> extends SourceOptions {
  files: SourceFile<Config>[];
  render?: "static";
  audience?: never;
}

/** A source whose files a function reads, and reads again once they are stale. */
export type DynamicSource<Config extends SourceConfig = SourceConfig> = SourceOptions & {
  /** Reads the files, in the `audience` of a request when the source has `audience`. */
  files: (env: { audience?: string }) => Awaitable<SourceFile<Config>[]>;
  render?: "dynamic";
  /** Runs when the source is marked stale. */
  invalidate?: () => void;
  /**
   * The audience of each request, like the role of its reader, whose files `files` reads. A site with an audience
   * renders every page on demand, and `undefined` is the content anyone may read, which the build reads too.
   */
  audience?: {
    /** The cookies `get` reads, like the session cookie. A request without them has no audience. */
    cookies: readonly [string, ...string[]];
    /** The audience of a request that carries one of `cookies`. */
    get: (request: Request) => Awaitable<string | undefined>;
  };
} & (
    | {
        /** @defaultValue "memory" */
        cache?: "memory";
        /** How long the files stay fresh, in milliseconds, or a function of the audience. */
        staleTime?: number | ((env: { audience?: string }) => number | undefined);
      }
    | {
        /** The source caches its files, and a new list of files, compared by item, revalidates it. */
        cache: "custom";
      }
  );

/**
 * A content source of Fumadocs. When `files` is a function, the source is dynamic and its pages render on demand, unless
 * it has `render: "static"`.
 */
export type Source<Config extends SourceConfig = SourceConfig> =
  | StaticSource<Config>
  | (SourceOptions & {
      /** Reads the files once, when the site starts, like the pages of a document that loads only when the site needs it. */
      files: () => Awaitable<SourceFile<Config>[]>;
      /** The build generates the pages, as those of a `files` array. */
      render: "static";
      audience?: never;
    })
  | DynamicSource<Config>;

type FileOf<S> = S extends { files: readonly (infer F)[] }
  ? F
  : S extends { files: (...args: never[]) => infer R }
    ? Awaited<R> extends readonly (infer F)[]
      ? F
      : never
    : never;

export type ConfigOf<S> = {
  pageData: Extract<FileOf<S>, { type: "page"; data: unknown }>["data"];
  metaData: Extract<FileOf<S>, { type: "meta"; data: unknown }>["data"];
};

/** A content page. `type` is the key of its source when the site has sources by key. */
export interface Page<
  Type extends string | undefined = string | undefined,
  Data extends SourcePageData = SourcePageData,
> {
  type: Type;
  /** The path in the source, like `guide/install.md`. */
  path: string;
  absolutePath?: string;
  slugs: string[];
  url: string;
  data: Data;
  /** The params of a page of a dynamic file. */
  params?: Record<string, string>;
  locale?: string;
}

/** A meta file, which holds the data of a folder. */
export interface Meta<
  Type extends string | undefined = string | undefined,
  Data extends MetaData = MetaData,
> {
  type: Type;
  path: string;
  absolutePath?: string;
  data: Data;
}

/** The type of a value once the server sends it to the browser as JSON, with Vue nodes rendered to HTML. */
export type Jsonify<T> = unknown extends T ? T : [T] extends [Json] ? T : JsonValue<T>;
// A type that is JSON already stays as it is, so a recursive one, like a JSON schema, stays readable.
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type JsonValue<T> = T extends { toJSON(): infer J }
  ? Jsonify<J>
  : T extends string | number | boolean | null
    ? T
    : T extends readonly unknown[]
      ? { -readonly [I in keyof T]: JsonItem<T[I]> }
      : T extends Unsent | ((...args: never[]) => unknown)
        ? never
        : T extends object
          ? {
              [
                K in keyof T as K extends symbol ? never : [T[K]] extends [Unsent] ? never : K
              ]: JsonNode<T[K]>;
            }
          : never;
type JsonItem<T> = T extends undefined ? null : JsonNode<T>;
// What an object leaves out, as JSON does, and what the server can't send, which fails as it serializes.
type Unsent =
  | undefined
  | symbol
  | bigint
  | RegExp
  | ReadonlyMap<unknown, unknown>
  | ReadonlySet<unknown>;
// A type that takes any value, like an interface of no members as `Data` of hast, takes a component too.
type JsonNode<T> = Component extends T
  ? symbol extends T
    ? Jsonify<T>
    : string | Jsonify<Exclude<T, Component>>
  : T extends VNode | ((...args: never[]) => unknown) | (abstract new (...args: never[]) => unknown)
    ? string
    : Jsonify<T>;

/** The page data the browser receives. A plugin declares the fields its `transformPage` adds in `pageData`. */
export interface PageData {
  /** The page's title. */
  title?: string;
  /** The page's summary or meta description. */
  description?: string;
  /** Uses the page's full width. */
  full?: boolean;
  /** The URL of the page's file on the `site.git` host. */
  githubUrl?: string;
  /** When the content last changed, as an ISO date. */
  lastModified?: string;
  /** The URL of the page's Markdown. */
  markdownUrl?: string;
  /**
   * Keeps the page out of search engines and of every list of pages, like the sitemap, the feeds, `llms.txt` and the
   * search. A page shown in the fallback language stays in the search of its language.
   */
  noindex?: boolean;
  /** The page's color mode, which the reader can't change on it. */
  colorMode?: ColorModePreference;
  /** The `layout` from a content page's data, when it's a string. */
  layout?: string;
  /** The paths of the data routes the page reads, which a navigation loads before showing the page. */
  dataRoutes?: string[];
}

/** A page or a body the theme renders with its component named `type`, from the props each type declares. */
export type View<V = any> = V extends unknown
  ? { [K in keyof V & string]: { type: K; props: V[K] } }[keyof V & string]
  : never;

/**
 * A link of a page to a file, by the path of the file from the project root, like `content/c#.md`, and the query and
 * hash of the link, which the URL of the file's page keeps.
 */
export interface PageLink {
  file: string;
  suffix: string;
}

/**
 * The content of a page: a module whose default export is the content, with its id from the project root as `file`, like
 * `content/index.md?collection=docs`, HTML, or the `type` and `props` of a component of the theme's `bodies`.
 */
export type PageBody<B = any> =
  | {
      file: string;
      load: () => Promise<{
        default: unknown;
        links?: PageLink[];
        /** The sizes of the images of other sites, by URL. */
        imageSizes?: Record<string, SentSize>;
      }>;
    }
  | { html: string }
  | View<B>;

type ModuleBody = Extract<PageBody, { file: string }>;

type SentBody =
  | Exclude<PageBody, ModuleBody>
  | (Omit<ModuleBody, "load"> & {
      module: string;
      css?: string[];
      js?: string[];
      load?: ModuleBody["load"];
    });

export interface PageBodyContent {
  url: string;
  params: Record<string, string>;
  body?: SentBody;
  /** The URLs of the links to files, by the keys the module lists. */
  links?: Record<string, string>;
  /** The sizes of the images of other sites that the module lists, by URL. */
  imageSizes?: Record<string, SentSize>;
  /** The ids of the headings whose ids the render gives, by their keys, in the order they render. */
  headingIds?: Record<string, string[]>;
}

/** A page as the browser receives it: a content page, a view, a custom page or the not found page. */
export type PageContent = {
  /** The page's URL path, without the base path. */
  url: string;
  /** The page's resolved metadata, after the `transformPage` hooks. */
  pageData: PageData;
  head?: HeadTag[];
  /** In a built site, the URL of the entry of the app that the server's build links. */
  build?: string;
} & (
  | {
      kind: "content";
      /** The source key, or none with one source. */
      type?: string;
      /** The route params matched for a dynamic content file. */
      params: Record<string, string>;
      data: Record<string, unknown>;
      /** The page's headings for the table of contents. */
      toc: TOCEntry[];
      body?: SentBody;
      links?: Record<string, string>;
      /** Dimensions of external images referenced by the page, keyed by URL. */
      imageSizes?: Record<string, SentSize>;
      /** The ids of the headings whose ids the render gives, by their keys, in the order they render. */
      headingIds?: Record<string, string[]>;
    }
  | {
      kind: "view";
      type: string;
      /** Route parameters matched for the view. */
      params: RouteParams;
      props: Record<string, unknown>;
      contentOf?: Record<string, PageBodyContent>;
    }
  | {
      kind: "custom";
      /** The file's path as a route, like `/blog/[slug]`. */
      route: string;
      /** Route parameters matched for the custom page. */
      params: RouteParams;
      props: Record<string, unknown>;
      contentOf?: Record<string, PageBodyContent>;
    }
  | { kind: "not-found" }
);

/**
 * The page tree of Fumadocs, whose names and icons are Vue nodes. On the server, it keeps the fields plugins add, and the
 * browser receives names and icons as HTML.
 */
export namespace PageTree {
  export interface Root {
    $id?: string;
    $ref?: Folder["$ref"];
    type?: "root";
    name: Renderable;
    description?: string;
    children: Node[];
    /** Another tree, with the pages this tree leaves out. */
    fallback?: Root;
  }
  export type Node = Item | Separator | Folder;
  export interface Item {
    $id?: string;
    /** The file of the page. */
    $ref?: string;
    type: "page";
    name: Renderable;
    url: string;
    external?: boolean;
    description?: string;
    icon?: Renderable;
  }
  export interface Separator {
    $id?: string;
    type: "separator";
    name?: Renderable;
    icon?: Renderable;
  }
  export interface Folder {
    $id?: string;
    /** The files of the folder and of its meta file. */
    $ref?: { meta?: string; folder: string };
    type: "folder";
    name: Renderable;
    description?: string;
    /** A root folder is a sidebar tab. A string names its kind. */
    root?: boolean | string;
    defaultOpen?: boolean;
    collapsible?: boolean;
    index?: Item;
    icon?: Renderable;
    children: Node[];
  }
}

// The shape `deserializePageTree()` of Fumadocs reads.
export interface SerializedPageTree {
  $fumadocs_loader: "page-tree";
  data: object;
}

// The types of the content loader of Fumadocs, declared here: its own declarations import those of the MDX plugins for
// their augmentations, which would add MDX nodes to the `hast` and `mdast` of a site.

type StorageFile<F> = F extends Page
  ? Omit<F, "url" | "locale"> & { format: "page" }
  : F & { format: "meta" };

/** The files the loader reads, typed by the pages and meta files of a site. */
export interface ContentStorage<P extends Page = Page, M extends Meta = Meta> {
  files: Map<string, StorageFile<P | M>>;
  folders: Map<string, string[]>;
  read(path: string): StorageFile<P | M> | undefined;
  /** The children of a folder, by their paths. */
  readDir(path: string): string[] | undefined;
  write(path: string, file: StorageFile<P | M>): void;
  delete(path: string, recursive?: boolean): boolean;
  getFiles(): string[];
  makeDir(path: string): void;
  /** Always `undefined`, for inferring types. */
  $inferPage: StorageFile<P>;
  /** Always `undefined`, for inferring types. */
  $inferMeta: StorageFile<M>;
}

interface PageTreeOptions {
  /** The URL of a page from its slugs. */
  url: (slugs: string[], locale?: string) => string;
  idPrefix?: string;
  /** Build the tree of the pages the tree leaves out. @defaultValue true */
  generateFallback?: boolean;
  /** Data for the transformers. */
  context?: Record<string, unknown>;
  /** How siblings sort, by `localeCompare`. */
  sort?: { by?: "name" | "path"; locales?: Intl.LocalesArgument; options?: Intl.CollatorOptions };
}

/** Changes the nodes of the page tree while the loader builds it, a function per kind of node. */
export interface PageTreeTransformer<S extends ContentStorage = ContentStorage> {
  file?: (this: TransformerContext<S>, node: PageTree.Item, filePath?: string) => PageTree.Item;
  folder?: (
    this: TransformerContext<S>,
    node: PageTree.Folder,
    folderPath: string,
    metaPath?: string,
  ) => PageTree.Folder;
  separator?: (this: TransformerContext<S>, node: PageTree.Separator) => PageTree.Separator;
  root?: (this: TransformerContext<S>, node: PageTree.Root) => PageTree.Root;
}

// The loader's `this` without its list of transformers, which reads files and gives them to a transformer, so a
// transformer for any site wouldn't fit a site with typed files.
interface TransformerContext<S extends ContentStorage> {
  builder: {
    resolveFlattenPath(name: string, format: string): string;
    root(id?: string, path?: string): PageTree.Root;
  };
  /** The file storage of every source, for the tree's language. */
  storage: S;
  storages?: Record<string, S>;
  locale?: string;
  custom?: Record<string, unknown>;
  options: PageTreeOptions;
  /** The tree language's texts, by key. */
  texts: Readonly<Record<string, string>>;
}

/** The options of the Fumadocs content loader, with Vue nodes for icons. */
export interface LoaderOptions<S extends ContentStorage = ContentStorage> {
  /** Slugs before every page's slugs. */
  baseSlugs?: string[];
  /** A page's slugs, or none for the slugs from its path, which `next()` gives. */
  slugs?: (file: S["$inferPage"], next: () => string[]) => string[] | undefined;
  /** A page's URL from its slugs, with `%`, `?` and `#` escaped as a link needs them, and its language. */
  url?: (slugs: string[], locale?: string) => string;
  /** Turns a file's `icon` into its node's icon. */
  icon?: (icon: string | undefined) => Renderable | undefined;
  /** Options and transformers for building the page tree. */
  pageTree?: Partial<PageTreeOptions> & {
    /** Change the page tree, before the `transformPageTree` of plugins. */
    transformers?: PageTreeTransformer<S>[];
  };
}

type LoaderConfig = { page: Page; meta: Meta; i18n: I18nConfig | undefined };

/** The content loader of Fumadocs. */
export interface LoaderOutput<Config extends LoaderConfig = LoaderConfig> {
  pageTree: Config["i18n"] extends I18nConfig ? Record<string, PageTree.Root> : PageTree.Root;
  getPageTree: (locale?: string) => PageTree.Root;
  /** The page of a link: a relative path of a file, like `./page.md`, or the path of a page. */
  getPageByHref: (
    href: string,
    options?: { language?: string; dir?: string },
  ) => { page: Config["page"]; hash?: string } | undefined;
  /** The href of a link of `parent`, like a relative path of a file. */
  resolveHref(href: string, parent: Config["page"]): string;
  getPages: (language?: string) => Config["page"][];
  /** Each language with its pages, none without `i18n`. */
  getLanguages: () => { language: string; pages: Config["page"][] }[];
  /** A page by its slugs, with the props its content receives. */
  getPage: (
    slugs: string[] | undefined,
    options?: string | { language?: string; props?: Record<string, unknown> },
  ) => Config["page"] | undefined;
  getPageByUrl: (url: string, language?: string) => Config["page"] | undefined;
  getNodePage: (node: PageTree.Item, language?: string) => Config["page"] | undefined;
  getNodeMeta: (
    node: PageTree.Folder | PageTree.Root,
    language?: string,
  ) => Config["meta"] | undefined;
  /** The page tree as JSON, with names and icons as HTML. */
  serializePageTree: (tree: PageTree.Root) => Promise<SerializedPageTree>;
}

export interface DynamicLoader {
  get: () => Promise<LoaderOutput>;
  /** Reads the dynamic sources again now. */
  revalidate: (source?: string) => Promise<void>;
  /** Drops what the dynamic sources read. */
  invalidate: (source?: string) => void;
}
