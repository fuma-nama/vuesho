import type { Folder, Item, Root } from "vuesho/page-tree";
import { isMarkdownPreferred } from "fumadocs-core/negotiation";
import { llms } from "fumadocs-core/source/llms";
import type { Context } from "../site/context";
import type { AppShape, PageEnv, PageRoute, Plugin } from "../site/plugin";
import { decodePath, escapeSitePath, unescapeSitePath } from "../routes/paths";
import { copyResponse } from "../server/platform";
import { createCache } from "../site/cache";
import { collectListedPages, localizeFile, toPageFile, createPageFileRoute } from "./site-files";
import type { Awaitable } from "../site/types";

export interface LLMsOptions<C extends AppShape = AppShape> {
  /** The path of the page index. @defaultValue "/llms.txt" */
  path?: string;
  /** The path of one file with every page's Markdown, or `false` for none. @defaultValue "/llms-full.txt" */
  full?: string | false;
  /**
   * Picks the pages that have a Markdown version at `<page>.md`: a content page, or a page of a route with Markdown. A
   * page it returns `false` for has none and is left out of the files, which never list a page with `noindex`.
   */
  filter?: (env: PageEnv<C>) => boolean;
  /**
   * Tells whether a page tree folder is a section. A section has its own `llms-full.txt` at its URL, like
   * `/docs/llms-full.txt`, which `llms.txt` links to. Root folders are sections by default.
   */
  section?: (
    folder: Folder,
    env: { lang: C["lang"] },
  ) =>
    | boolean
    | {
        /** The path of its files, in place of the URL of its index page. */
        asPath?: string;
        /** Lists the section in the `llms.txt` around it as one link to its own `llms.txt`, which lists its pages. */
        collapse?: boolean;
      };
  /**
   * Changes the text of each `llms.txt`: the one at `path`, and each collapsed section's. It receives the plugin's text
   * and the file's path without the base path, and returns the text to serve.
   */
  index?: (text: string, env: { lang: C["lang"]; path: string }) => Awaitable<string>;
  /**
   * Answers a page request that prefers Markdown, with `Accept: text/markdown`, with the page's Markdown: on a server,
   * and for generated pages on a host that routes on request headers.
   *
   * @defaultValue true
   */
  negotiate?: boolean;
}

// A host matches this with its own engine, without lookaround or a comparison of qualities, so it takes the types that
// `isMarkdownPreferred()` of Fumadocs reads as Markdown with no `q` below 1.
const PARAM = String.raw`;\s*(?:[^qQ,;\s][^,;]*|[qQ][^=,;\s][^,;]*|[qQ]\s*=\s*1[^,;]*)?`;
export const MARKDOWN_ACCEPT = String.raw`(?:.*,)?\s*text/(?:markdown|x-markdown|plain)\s*(?:${PARAM})*(?:,.*)?`;

const SECTION_ROUTE = "/[...path].txt";
const INDEX = "/llms.txt";
const FULL = "/llms-full.txt";

function varyAccept(response: Response): Response {
  const out = copyResponse(response);
  out.headers.append("Vary", "Accept");

  return out;
}

function prunePageTree<T extends Root | Folder>(node: T, kept: (item: Item) => boolean): T {
  const out = { ...node, children: [] as Root["children"] };

  for (const child of node.children) {
    if (child.type === "page" && !kept(child)) continue;

    if (child.type !== "folder") {
      out.children.push(child);
      continue;
    }

    const folder = prunePageTree(child, kept);
    if (folder.children.length > 0 || folder.index) out.children.push(folder);
  }

  if ("index" in out && out.index && !kept(out.index)) delete out.index;
  return out;
}

/**
 * Serves `/llms.txt`, `/llms-full.txt` and the files of the sections of the page tree for LLMs, built with `llms()` of
 * Fumadocs, and the Markdown of each page at `<page>.md`.
 */
export function llmsPlugin<C extends AppShape = AppShape>({
  path = "/llms.txt",
  full = "/llms-full.txt",
  filter,
  section,
  index,
  negotiate = true,
}: LLMsOptions<NoInfer<C>> = {}): Plugin<C> {
  const hasMarkdown = (env: PageEnv<C>) => filter?.(env) ?? true;
  const createEnv = (ctx: Context<C>, page: C["page"]): PageEnv<C> => ({
    page,
    path: page.url,
    lang: page.locale ?? ctx.defaultLanguage,
  });

  const servedRoutes = new WeakMap<object, ReadonlySet<PageRoute<C>>>();
  const files = createCache<ReturnType<typeof makeFiles>>();
  const getFiles = (ctx: Context<C>, lang: C["lang"]) =>
    files([ctx.getLoader(), lang], () => makeFiles(ctx, lang));

  async function makeFiles(ctx: Context<C>, lang: C["lang"]) {
    const loader = ctx.getLoader();
    const of = ctx.i18n ? lang : undefined;
    const pages = await collectListedPages(ctx, { lang, keep: hasMarkdown });
    const listed = new Map(
      pages.map(({ env, pageData }) => [env.page!, { url: env.path, pageData }]),
    );

    const findListed = (page: C["page"] | undefined) => page && listed.get(page);

    const tree = prunePageTree(loader.getPageTree(of), (item) => {
      const page = loader.getNodePage(item, of);
      return !page || listed.has(page);
    });

    const site = ctx.getSite(lang);
    const toText = (value: unknown) => (typeof value === "string" ? value : "");

    const files = llms(
      // The tree is replaced so the files cover one language. Fumadocs types an icon of the data as text.
      { ...loader, getPageTree: () => tree } as never,
      {
        filter: (page) => listed.has(page as unknown as C["page"]),
        section: section && ((folder) => section(folder, { lang })),
        renderName(node) {
          if (!("type" in node)) return site.name ?? toText(node.name);

          const own = node.type === "page" ? findListed(loader.getNodePage(node, of)) : undefined;
          return own?.pageData.title ?? toText(node.name);
        },
        renderDescription(node) {
          if (!("type" in node)) return site.description ?? "";

          const own = node.type === "page" ? findListed(loader.getNodePage(node, of)) : undefined;
          return own?.pageData.description ?? toText(node.description);
        },
        // The loader encodes the URLs it makes, so a path of the site is decoded first.
        renderUrl: ({ url }) =>
          url.startsWith("/") ? ctx.absoluteUrl(decodePath(url) ?? url) : url,
        async renderPage(page) {
          const markdown = await ctx.getPageMarkdown(findListed(page)!.url);
          return markdown ?? "";
        },
      },
    );

    return {
      async list() {
        const names = await files.files(of);
        return names.map((file) => decodePath(file) ?? file);
      },
      async serve(file: string, at = file) {
        const response = await files.serve(file, of);
        if (!response || !index || !file.endsWith(INDEX)) return response;

        const text = await index(await response.text(), { lang, path: at });
        return new Response(text, response);
      },
    };
  }

  return {
    name: "llms",
    middleware: negotiate
      ? {
          async handle(request, next, { page }) {
            const path = decodePath(new URL(request.url).pathname.slice(this.base.length - 1));
            if (request.method !== "GET" || path !== page) return next();

            if (isMarkdownPreferred(request)) {
              const markdown = await next(toPageFile(page, ".md"));
              if (markdown.ok) {
                const out = varyAccept(markdown);
                out.headers.set("Cache-Control", "private");

                return out;
              }
            }

            const response = await next();
            return response.headers.get("Content-Type")?.startsWith("text/html")
              ? varyAccept(response)
              : response;
          },
          varies: ["Accept"],
        }
      : undefined,
    build: negotiate
      ? (output) => {
          const byPath = new Map(output.files.map((file) => [file.path, file]));

          for (const file of output.files) {
            if (!file.path.endsWith(".md")) continue;

            const page = byPath.get(
              file.path === "/index.md" ? "/" : file.path.slice(0, -".md".length),
            );

            if (page?.file.endsWith(".html")) {
              output.negotiate(page, file, { header: "Accept", value: MARKDOWN_ACCEPT });
            }
          }
        }
      : undefined,
    transformPage(_, env) {
      const served = env.route ? servedRoutes.get(this)?.has(env.route) : true;
      if (served && hasMarkdown(env)) return { markdownUrl: toPageFile(env.path, ".md") };
    },
    routes({ createApi }) {
      const render = this.getContentRender();
      const own = new Set<string>();

      for (const lang of this.languages) {
        const files: [string, string][] = [[path, INDEX]];
        if (full !== false) files.push([full, FULL]);

        for (const [file, name] of files) {
          const at = localizeFile(this, lang, file);
          own.add(at);
          createApi({
            path: at,
            render,
            GET: async () => {
              const own = await getFiles(this, lang);
              return (await own.serve(name, at)) ?? new Response(null, { status: 404 });
            },
          });
        }
      }

      const listSections = async (files: Awaited<ReturnType<typeof getFiles>>) =>
        (await files.list()).filter(
          (file) => file.endsWith(".txt") && file !== INDEX && file !== FULL && !own.has(file),
        );

      createApi({
        path: SECTION_ROUTE,
        render,
        ...(render === "static" && {
          staticParams: async () => {
            const files = await Promise.all(
              this.languages.map(async (lang) => listSections(await getFiles(this, lang))),
            );

            return files.flat().map((file) => ({
              path: file.slice(1, -".txt".length).split("/").map(unescapeSitePath),
            }));
          },
        }),
        GET: async (_, { params }) => {
          const file = `/${params.path.map(escapeSitePath).join("/")}.txt`;
          const files = await getFiles(this, this.getLanguage(file));
          if (!(await listSections(files)).includes(file)) {
            return new Response(null, { status: 404 });
          }

          return (await files.serve(file)) ?? new Response(null, { status: 404 });
        },
      });
    },
    deriveRoutes({ createApi }, { lang }) {
      if (lang !== this.defaultLanguage) return;

      const routes = this.getPageRoutes().filter((route) => route.markdown);
      servedRoutes.set(this, new Set(routes));

      const listPages = () => {
        const urls: string[] = [];
        for (const page of this.getPages()) {
          if (hasMarkdown(createEnv(this, page))) urls.push(page.url);
        }

        for (const route of routes) {
          for (const { path } of route.pages) {
            if (hasMarkdown({ route, path, lang: route.lang })) urls.push(path);
          }
        }

        return urls;
      };

      createApi(
        createPageFileRoute(".md", listPages, async (url, request) => {
          const page = this.getPage(url);

          const served = page
            ? hasMarkdown(createEnv(this, page))
            : (await this.getPageEnv(url, request))?.pageData.markdownUrl !== undefined;
          if (!served) return new Response(null, { status: 404 });

          const text = await this.getPageMarkdown(url, request);
          if (text === undefined) return new Response(null, { status: 404 });

          return new Response(`${text}\n`, {
            headers: { "Content-Type": "text/markdown; charset=utf-8" },
          });
        }),
      );
    },
  };
}
