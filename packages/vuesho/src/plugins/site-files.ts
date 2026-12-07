import { escapeUTF8 } from "entities/escape";
import { escapeSitePath, unescapeSitePath } from "../routes/paths";
import type { Context } from "../site/context";
import { warn } from "../site/error";
import type { ApiRoute, AppShape, PageEnv } from "../site/plugin";
import type { Awaitable, PageData } from "../site/types";

export const toFullUrl = (ctx: Context<any>, url: string): string =>
  /^\/(?!\/)/.test(url) ? ctx.absoluteUrl(url) : url;

export function localizeFile(ctx: Context<any>, lang: string, path: string): string {
  return lang === ctx.defaultLanguage ? path : ctx.localizePath(lang, path);
}

export function warnWithoutBaseUrl(ctx: Context<any>, what: string): void {
  if (ctx.site.baseUrl) return;
  warn(
    `${what}, so it needs \`site.baseUrl\`, the origin of the deployed site, like "https://docs.example.com".`,
  );
}

export function formatXmlElement(
  name: string,
  value: string | number | undefined,
  attrs = "",
): string {
  if (value === undefined) return "";
  return `<${name}${attrs}>${escapeUTF8(String(value))}</${name}>`;
}

export function formatXmlAttribute(name: string, value: string | undefined): string {
  return value === undefined ? "" : ` ${name}="${escapeUTF8(value)}"`;
}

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

export const toPageFile = (url: string, ext: string) =>
  url === "/" ? `/index${ext}` : `${url}${ext}`;

const parsePageParam = (segments: string[]) => {
  const path = segments.map(escapeSitePath).join("/");
  return path === "index" ? "/" : `/${path}`;
};

export function createPageFileRoute(
  ext: string,
  pages: () => Awaitable<string[]>,
  GET: (url: string, request: Request) => Awaitable<Response>,
): ApiRoute<`/[...path]${string}`> {
  return {
    path: `/[...path]${ext}`,
    async staticParams() {
      const urls = await pages();
      return urls.map((url) => ({
        path: url === "/" ? ["index"] : url.slice(1).split("/").map(unescapeSitePath),
      }));
    },
    page: (params) => parsePageParam(params.path),
    GET: (request, { params }) => GET(parsePageParam(params.path), request),
  };
}
