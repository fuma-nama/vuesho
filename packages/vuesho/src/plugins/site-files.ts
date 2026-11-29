// What the plugins share that write the files of the site for other programs: a sitemap, a feed, `robots.txt`, and a
// file per page, like the Markdown of `llms.txt` at `/guide.md` and the Open Graph image at `/guide.webp`.
import { escapeUTF8 } from "entities/escape";
import type { Context } from "../site/context";
import { warn } from "../site/error";
import type { ApiRoute, AppShape, PageEnv } from "../site/plugin";
import type { Awaitable, PageData } from "../site/types";

/** The full URL of a path of the site, from `site.baseUrl`, while a URL of another site stays as it is. */
export const toFullUrl = (ctx: Context<any>, url: string): string =>
  /^\/(?!\/)/.test(url) ? ctx.absoluteUrl(url) : url;

/**
 * The default language's file is at the root and every other language's file is under its prefix, whatever
 * `i18n.hideLocale` says.
 */
export function localizeFile(ctx: Context<any>, lang: string, path: string): string {
  return lang === ctx.defaultLanguage ? path : ctx.localizePath(lang, path);
}

/** Warns in the build that `what` needs full URLs, which a site without `site.baseUrl` can't give. */
export function warnWithoutBaseUrl(ctx: Context<any>, what: string): void {
  if (ctx.site.baseUrl) return;
  warn(
    `${what}, so it needs \`site.baseUrl\`, the origin of the deployed site, like "https://docs.example.com".`,
  );
}

/** An XML element with text, or nothing without a value. `attrs` are written by `formatXmlAttribute()`. */
export function formatXmlElement(
  name: string,
  value: string | number | undefined,
  attrs = "",
): string {
  if (value === undefined) return "";
  return `<${name}${attrs}>${escapeUTF8(String(value))}</${name}>`;
}

/** An attribute of an XML element, or nothing without a value. */
export function formatXmlAttribute(name: string, value: string | undefined): string {
  return value === undefined ? "" : ` ${name}="${escapeUTF8(value)}"`;
}

/**
 * The pages that a list of pages names, like a sitemap or a feed: the content pages of `lang`, or of every language, and
 * with `routes` the pages of the page routes too. A page that `keep` refuses is left out before its page data is read,
 * and a page with `noindex`, like one shown in the fallback language, after. `read` reads more of each page, with its
 * page data.
 */
export async function collectListedPages<C extends AppShape, T = undefined>(
  ctx: Context<C>,
  options: {
    lang?: C["lang"];
    routes?: boolean;
    keep?: (env: PageEnv<C>) => boolean;
    read?: (env: PageEnv<C>) => Promise<T>;
  } = {},
): Promise<{ env: PageEnv<C>; pageData: PageData; read: T }[]> {
  const { lang, routes, keep = () => true, read } = options;
  const envs: PageEnv<C>[] = [];
  const add = (env: PageEnv<C>) => {
    if (keep(env)) envs.push(env);
  };

  for (const page of ctx.getPages(lang)) {
    add({ page, path: page.url, lang: page.locale ?? ctx.defaultLanguage });
  }

  if (routes) {
    for (const route of ctx.getPageRoutes()) {
      for (const { path } of route.pages) add({ route, path, lang: route.lang });
    }
  }

  const pages = await Promise.all(
    envs.map(async (env) => {
      const [pageData, extra] = await Promise.all([
        env.route ? ctx.getPageData(env.route, env.path) : ctx.getPageData(env.page),
        read?.(env),
      ]);
      return { env, pageData, read: extra as T };
    }),
  );

  return pages.filter(({ pageData }) => !pageData.noindex);
}

/** The file of a page, `/index<ext>` for the home, since `/<ext>` would be a hidden file. */
export const toPageFile = (url: string, ext: string) =>
  url === "/" ? `/index${ext}` : `${url}${ext}`;

const parsePageParam = (segments: string[]) => {
  const path = segments.join("/");
  return path === "index" ? "/" : `/${path}`;
};

/**
 * The route of the files of pages at `<page><ext>`, which follows the render mode of each page. One route serves every
 * language, since the home of a language has its file at `/<lang><ext>`, which no route under the prefix of the language
 * matches. `pages` gives the URLs of the pages that have a file, and `GET` receives the URL of the page.
 */
export function createPageFileRoute(
  ext: string,
  pages: () => Awaitable<string[]>,
  GET: (url: string, request: Request) => Awaitable<Response>,
): ApiRoute<`/[...path]${string}`> {
  return {
    path: `/[...path]${ext}`,
    async staticParams() {
      const urls = await pages();
      return urls.map((url) => ({ path: url === "/" ? ["index"] : url.slice(1).split("/") }));
    },
    page: (params) => parsePageParam(params.path),
    GET: (request, { params }) => GET(parsePageParam(params.path), request),
  };
}
