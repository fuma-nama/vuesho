import {
  type AppShape,
  type Context,
  createCache,
  type HeadEnv,
  type PageEnv,
  VueshoError,
} from "vuesho/config";
import { findPageByUrl, type AgentPageLink } from "./page-url";
import {
  createIndex,
  saveIndex,
  searchIndex,
  type ExportedIndex,
  type PageDocument,
  type PageIndex,
  type PageResult,
} from "./search";

/** What an AI plugin reads of a page: its search indexes it, and its tools list and return it. */
export interface AgentDocument {
  title: string;
  description?: string;
  /** The text of the page as Markdown. */
  content: string;
}

export interface AgentPagesOptions<C extends AppShape = AppShape> {
  /**
   * Leaves out a page when it returns `false`: a content page in `page`, or a page route's page in `route`. The plugin
   * reads the pages whose page data has `markdownUrl` and no `noindex`, as `llms.txt` lists them, which `filter`
   * narrows.
   */
  filter?: (env: PageEnv<C>) => boolean;
  /**
   * The document the plugin reads for a page. It receives the default: the page data's title and description, and the
   * page's Markdown from `getPageMarkdown()`.
   */
  getDocument?: (
    this: Context<C>,
    document: AgentDocument,
    page: HeadEnv<C>,
  ) => AgentDocument | Promise<AgentDocument>;
}

/** Whether agents read a page: it has a Markdown version, and no `noindex`. */
const isReadable = ({ pageData }: HeadEnv<any>) => !!pageData.markdownUrl && !pageData.noindex;

/** The pages of a language with their page data: its content pages, then the pages of its page routes. */
async function loadPages<C extends AppShape>(
  ctx: Context<C>,
  lang: C["lang"],
): Promise<HeadEnv<C>[]> {
  const pages: PageEnv<C>[] = [];
  for (const page of ctx.getPages(lang)) pages.push({ page, path: page.url, lang });
  for (const route of ctx.getPageRoutes()) {
    if (route.lang !== lang) continue;
    for (const { path } of route.pages) pages.push({ route, path, lang });
  }

  return Promise.all(
    pages.map(async (env) => {
      const pageData =
        env.route === undefined
          ? await ctx.getPageData(env.page)
          : await ctx.getPageData(env.route, env.path);
      return { ...env, pageData };
    }),
  );
}

/**
 * The pages the AI plugins read without a `filter`, each with the path of its Markdown, which WebMCP's `read_page`
 * fetches.
 */
export async function listMarkdownPages<C extends AppShape>(
  ctx: Context<C>,
  lang: C["lang"],
): Promise<AgentPageLink[]> {
  const links: AgentPageLink[] = [];
  for (const page of await loadPages(ctx, lang)) {
    if (isReadable(page)) links.push({ path: page.path, markdownUrl: page.pageData.markdownUrl! });
  }

  return links;
}

// The tools of agents search an index of their own, beside the search plugin of the site: a search plugin is a plain
// plugin, which another plugin can't search through, and the site may have none. As in Fumapress's AI package
// (`packages/ai/src/search.ts`), the index holds the documents that `get_page` returns.
//
// The documents of a language and their index are made once per content, since `getLoader()` gives a new object
// whenever the content changes, and per options, so the plugins with the default options share them.
const documentsCache =
  createCache<Promise<{ pages: ReadPage[]; documents: PageDocument[]; index: PageIndex }>>();

/** A page an AI plugin reads, with its document, which `get_page` finds by a URL. */
interface ReadPage extends AgentPageLink {
  document: AgentDocument;
}

/** The pages an AI plugin reads, their documents and their search, by its options. */
export function createAgentPages<C extends AppShape>({
  filter,
  getDocument,
}: AgentPagesOptions<C> = {}) {
  async function readDocument(
    ctx: Context<C>,
    page: HeadEnv<C>,
  ): Promise<AgentDocument | undefined> {
    if (!isReadable(page) || (filter && !filter(page))) return;

    // A page without Markdown, like a view whose route has no `markdown`, has nothing to read.
    const content = await ctx.getPageMarkdown(page.path);
    if (content === undefined) return;

    const { title = page.path, description } = page.pageData;
    const document: AgentDocument = { title, description, content };
    return getDocument ? getDocument.call(ctx, document, page) : document;
  }

  const loadDocuments = (ctx: Context<C>, lang: C["lang"]) =>
    documentsCache([ctx.getLoader(), lang, filter, getDocument], async () => {
      const all = await loadPages(ctx, lang);
      const read = await Promise.all(all.map((page) => readDocument(ctx, page)));

      const pages: ReadPage[] = [];
      const documents: PageDocument[] = [];
      for (const [i, { path, pageData }] of all.entries()) {
        const document = read[i];
        if (!document) continue;

        pages.push({ path, markdownUrl: pageData.markdownUrl!, document });
        const { title, description = null, content } = document;
        documents.push({ url: path, title, description, content });
      }

      return { pages, documents, index: createIndex(ctx.getSite(lang).lang, documents) };
    });

  return {
    /**
     * Fails the start of the site when it has content pages but none has `markdownUrl`, since the plugin would then read
     * nothing. Each plugin calls it in `configure`.
     */
    async check(ctx: Context<C>) {
      // Only content pages count, since the page routes are made after `configure`.
      const pages = ctx.getPages();
      for (const page of pages) {
        const { markdownUrl } = await ctx.getPageData(page);
        if (markdownUrl) return;
      }

      if (pages.length > 0) {
        throw new VueshoError(
          "The AI plugins read the pages that have a Markdown version, and no page of the site has one: list `llmsPlugin()` of `vuesho/config` in `.plugins()`, as `recommendedPreset()` does, and check that its `filter` keeps the pages agents should read.",
        );
      }
    },

    /** The pages as `list_pages` lists them. */
    async list(ctx: Context<C>, lang: C["lang"]): Promise<string> {
      const { documents } = await loadDocuments(ctx, lang);

      const lines: string[] = [];
      for (const { url, title, description } of documents) {
        lines.push(`- [${title}](${url})${description ? `: ${description}` : ""}`);
      }

      return lines.join("\n");
    },

    async search(
      ctx: Context<C>,
      query: string,
      { lang = ctx.defaultLanguage, limit }: { lang?: C["lang"]; limit?: number } = {},
    ): Promise<PageResult[]> {
      const { index } = await loadDocuments(ctx, lang);
      return searchIndex(index, query, limit);
    },

    /** The index of a language as JSON, which the browser searches on a static site. */
    async exportIndex(ctx: Context<C>, lang: C["lang"]): Promise<ExportedIndex> {
      const { index } = await loadDocuments(ctx, lang);
      return saveIndex(ctx.getSite(lang).lang, index);
    },

    /** The document of the page a URL names, which `get_page` returns. */
    async read(ctx: Context<C>, url: string): Promise<AgentDocument | undefined> {
      const loaded = await Promise.all(ctx.languages.map((lang) => loadDocuments(ctx, lang)));
      const pages = loaded.flatMap((each) => each.pages);
      return findPageByUrl(url, ctx.base, pages)?.document;
    },
  };
}
