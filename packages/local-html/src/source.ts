import path from "node:path";
import type { Root } from "hast";
import {
  createLocalContent,
  parseMeta,
  serveFolders,
  type LocalContent,
  type LocalSourceOptions,
} from "@vuesho/local-content";
import {
  createCache,
  type AppShape,
  type Context,
  type Plugin,
  type Source,
  type SourceConfig,
} from "vuesho/config";
import { defaultMetaSchema, type StandardSchemaV1 } from "vuesho/content";
import type { Highlighter } from "vuesho/highlight";
import {
  readMetadata,
  parseHtml,
  processHtml,
  type ContentOptions,
  type ProcessedHtml,
} from "./html";
import { toMarkdown } from "./markdown";
import { toTree } from "./tree";

type MetaData = SourceConfig["metaData"];

/** What the plugin reads of a page on the server, under a symbol key of its data, which the browser doesn't receive. */
interface HtmlPage {
  /** Processes the HTML of the page, once per version of the file. */
  load: () => ProcessedHtml;
  /** The path of the site of a relative URL of the page, like that of an image of the folder. */
  src: (url: string) => string | undefined;
  highlighter?: Highlighter | false;
}

const htmlKey: unique symbol = Symbol("vuesho:local-html");

const getHtmlPage = (page: { data: object }) => (page.data as { [htmlKey]?: HtmlPage })[htmlKey];

/** The key of a source of `createLocalHtml()` that holds its folder. */
const folderKey: unique symbol = Symbol("vuesho:local-html-folder");

/** The data of a page of a folder of HTML, `page.data`, which the browser receives as JSON. */
export interface LocalHtmlPageData {
  title: string;
  description?: string;
  icon?: string;
  /** The `content` of each `<meta name>` of the document, by its name, like `author`. */
  metadata: Record<string, string>;
}

export interface CreateLocalHtmlOptions<
  Meta extends StandardSchemaV1<unknown, MetaData> = StandardSchemaV1<unknown, MetaData>,
> extends ContentOptions {
  /**
   * The folder of HTML files, relative to the root of the project. The build copies the files of it that the server
   * reads into a built server's output, while a folder outside the project, given by its absolute path, is read where it
   * is.
   */
  dir: string;
  /**
   * Glob patterns for the content's files, relative to `dir`: the HTML files, one page each, and the meta files. Files
   * and folders starting with `.` are left out.
   *
   * @defaultValue ["**\/*.{html,json}"]
   */
  include?: string[];
  /**
   * Validates each meta file.
   * @defaultValue the fields of `metaSchema`
   */
  metaSchema?: Meta;
  /**
   * Highlights code blocks with a highlighter from `vuesho/highlight`, like `createHighlights({ themes })`, instead of
   * the site's. `false` leaves them as they are.
   *
   * @defaultValue the site's highlighter, which `highlight` of `markdown` of the config gives
   */
  highlighter?: Highlighter | false;
  /**
   * The route that serves the folder's other files, like the pages' images, and no other folder of the site. A server
   * reads them from the folder, and a build writes them.
   *
   * @defaultValue `{ path: "/local-html-files" }`
   */
  files?: { path: string };
}

/** A folder of HTML files, made by `createLocalHtml()`. */
export interface LocalHtml<Meta extends MetaData = MetaData> {
  /** Creates a dynamic content source of the pages of the folder, which the server reads at runtime. */
  source(options?: LocalSourceOptions): Source<{ pageData: LocalHtmlPageData; metaData: Meta }>;
}

/** The files that the route never serves: the pages and the meta files, even those that `include` leaves out. */
const CONTENT_FILE = /\.(html?|json|ya?ml)$/i;

/**
 * Reads a folder of HTML files as a content source at runtime, like `@fumadocs/local-html`, for pages that a site
 * receives rather than writes, like exported decks and reports. Each HTML file is a page, adapted to the docs as
 * `localHtmlPlugin()` renders it, and each JSON file a meta file. A read of the folder parses only the files that
 * changed.
 */
export function createLocalHtml<
  MetaSchema extends StandardSchemaV1<unknown, MetaData> = StandardSchemaV1<unknown, MetaData>,
>({
  dir,
  include = ["**/*.{html,json}"],
  metaSchema = defaultMetaSchema as never,
  highlighter,
  files = { path: "/local-html-files" },
  ...content
}: CreateLocalHtmlOptions<MetaSchema>): LocalHtml<StandardSchemaV1.InferOutput<MetaSchema>> {
  const folder: LocalContent = createLocalContent(
    async (file) => {
      if (path.extname(file.path) !== ".html") return parseMeta(file, metaSchema);

      const source = await file.read();
      // The folder keeps what each file parsed to, so a page keeps its metadata and parses its HTML again when it first
      // renders, rather than keeping the tree of its document.
      const { title, metadata } = readMetadata(parseHtml(source));

      let processed: ProcessedHtml | undefined;
      const page: HtmlPage = {
        load: () => (processed ??= processHtml(parseHtml(source), content)),
        src: (url) => folder.src(url, file.absolutePath),
        highlighter,
      };

      // The metas have the names of `@fumadocs/local-html`, since they are part of the format of the content: a file
      // written for it keeps its title, its description and its icon without an edit.
      return {
        type: "page",
        data: {
          title:
            metadata["fumadocs:title"] ||
            title ||
            path.posix.basename(file.path, path.extname(file.path)),
          description: metadata["fumadocs:description"] || metadata.description,
          icon: metadata["fumadocs:icon"],
          metadata,
          [htmlKey]: page,
        },
      };
    },
    {
      dir,
      include,
      files: {
        ...files,
        // The route serves the files that the pages reference, like images, and never a page or a meta file.
        serve: (file, entry) => entry === undefined && !CONTENT_FILE.test(file),
      },
    },
  );

  return {
    source(options) {
      // A source of HTML has the fields of the source of its folder but not its key, so `localContentPlugin()` leaves
      // the folder to `localHtmlPlugin()`.
      const { baseDir, staleTime, files } = folder.source(options) as Source & LocalSourceOptions;
      return { baseDir, staleTime, files, [folderKey]: folder } as never;
    },
  };
}

/** Declares the body that the pages of the plugin of HTML have. */
export type LocalHtmlPluginTypes = {
  bodies: {
    "local-html": {
      /** The content of the page, as a tree of HTML. */
      tree: Root;
    };
  };
};

/**
 * Renders the pages of every folder of `createLocalHtml()`, like the renderer of `@fumadocs/local-html`, with their
 * table of contents, search records and Markdown. Its theme renders the body `local-html` of a page with the Markdown
 * elements of `vuesho/components`. It serves every folder with `serveFolders()` of `@vuesho/local-content`: the other
 * files of the folder, like images, at the route of its files, the files that a built server reads in its output, and
 * in development a reload of the page when the folder changes, also a folder without a page yet.
 */
export function localHtmlPlugin<C extends AppShape>(): Plugin<C, LocalHtmlPluginTypes> {
  /** How the content of a page links to its files. */
  const createUrlOptions = (ctx: Context, html: HtmlPage) => ({
    file: html.src,
    withBase: (path: string) => ctx.addBasePath(path),
  });

  // The tree and the Markdown of a page for each start of the site, which has its own base path, made again after a
  // failure.
  const trees = createCache<Promise<Root>>();
  const texts = createCache<string>();

  return {
    name: "local-html",
    theme: "@vuesho/local-html/theme",
    ...serveFolders(folderKey),
    async getPageBody(page) {
      const html = getHtmlPage(page);
      if (!html) return;

      const tree = await trees([html, this], () =>
        toTree(html.load().content, {
          ...createUrlOptions(this, html),
          highlighter: html.highlighter,
        }),
      );
      return { type: "local-html", props: { tree } };
    },
    async getPageToc(page) {
      return getHtmlPage(page)?.load().toc;
    },
    async getPageStructuredData(page) {
      return getHtmlPage(page)?.load().structuredData;
    },
    async getPageText(page) {
      const html = getHtmlPage(page);
      if (!html) return;

      return texts([html, this], () =>
        toMarkdown(html.load().content, createUrlOptions(this, html)),
      );
    },
  };
}
