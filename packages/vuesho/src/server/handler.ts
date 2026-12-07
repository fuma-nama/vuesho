import type { ClientBuild } from "../assets/client-build";
import { LANGUAGE_COOKIE, detectReaderLanguage } from "../i18n/i18n";
import { parseLocale } from "../i18n/locale";
import { markdownPlugin } from "../markdown/site";
import { pagesPlugin } from "../pages/pages";
import { decodePath, normalizeUrlPath, toSitePath, toSiteUrl } from "../routes/paths";
import { respondNotFound } from "../routes/routes";
import { createStart, type Runtime, type SiteEnv } from "../site/context";
import { escapeUTF8 } from "entities/escape";
import { getErrorDetail, VueshoError } from "../site/error";
import { sitePlugin } from "../site/head";
import type { Site } from "../site/site";
import { renderDocument } from "./document";
import { copyResponse, toNativeRequest, cloneRequest, varyOn, copyContext } from "./platform";
import type { PageRenderEnv, RenderOutput } from "./render";

/** The options of `createFetchHandler()`. */
export interface HandlerOptions {
  /** The site, as `createSite()` returns it. */
  site: Site;
  /** Renders the app at a URL to HTML. @defaultValue an empty body, for a test of routes and middleware */
  render?: (env: PageRenderEnv) => Promise<RenderOutput>;
  /** The Nitro preset the site runs with, like `vercel`. */
  nitroPreset?: string;
}

export interface ServerOptions extends HandlerOptions, Omit<SiteEnv, "assets" | "builtIn"> {
  assets?: ClientBuild;
  start?: () => Promise<Runtime>;
  redirects?: Readonly<Record<string, string>>;
  onError?: (error: unknown, request: Request) => void;
}

const toUrl = (runtime: Runtime, path: string) =>
  toSiteUrl(runtime.ctx.base, path, runtime.trailingSlash);

export const toSiteEnv = (options: ServerOptions): SiteEnv => ({
  ...options,
  builtIn: [markdownPlugin(), pagesPlugin(), sitePlugin()],
});

function applyCacheControl(
  runtime: Runtime,
  page: string | undefined,
  response: Response,
): Response {
  if (!response.ok || response.headers.has("Cache-Control")) return response;
  const found =
    page === undefined ? undefined : runtime.routes.resolve(normalizeUrlPath(page))?.page;
  const control = found && runtime.ctx.getCacheControl(found);
  if (!control) return response;
  const out = copyResponse(response);
  out.headers.set("Cache-Control", control);

  if (control !== "private" && runtime.content.audienceKeys.length > 0) {
    varyOn(out.headers, "Cookie");
  }

  return out;
}

type RouteOf = (path: string, method: string) => ReturnType<Runtime["routes"]["find"]>;

export type MiddlewareChanges = (plugin: string) => void;

const ERROR_HTML =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><title>500: Internal Server Error</title></head><body><h1>500</h1><p>Internal Server Error</p></body></html>';

const isRead = (method: string) => method === "GET" || method === "HEAD";

const isDocument = ({ method, headers }: Request) =>
  isRead(method) && (headers.get("Accept") ?? "").includes("text/html");

export async function answerRequest(
  options: ServerOptions,
  runtime: Runtime,
  request: Request,
  changes?: MiddlewareChanges,
): Promise<Response> {
  const { ctx } = runtime;
  const url = new URL(request.url);
  const shown = toSitePath(url.pathname, ctx.base);
  if (shown === undefined) return respondNotFound();

  const canonical = toUrl(runtime, shown);
  if (canonical !== url.pathname) {
    if (isRead(request.method)) {
      return new Response(null, { status: 308, headers: { Location: canonical + url.search } });
    }

    url.pathname = canonical;
    request = cloneRequest(url, request);
  }

  const routes = new Map<string, ReturnType<RouteOf>>();
  const findRoute: RouteOf = (path, method) => {
    const key = `${method} ${path}`;

    let found = routes.get(key);
    if (!found) {
      found = runtime.routes.find(path, method);
      routes.set(key, found);
    }

    return found;
  };

  const middlewares = runtime.plugins.filter((plugin) => plugin.middleware);
  const runMiddleware = async (index: number, current: Request): Promise<Response> => {
    const plugin = middlewares[index];

    if (!plugin) {
      const target = new URL(current.url);
      const pathname = toSitePath(target.pathname, ctx.base);
      if (pathname === undefined) return respondNotFound();
      const found = await findRoute(pathname, current.method);
      const read = isRead(current.method);

      if (found.handler) {
        const response = await found.handler(current, { params: found.params });
        return read
          ? applyCacheControl(runtime, found.route.page?.(found.params), response)
          : response;
      }

      const respondNotAllowed = () => new Response("Method Not Allowed", { status: 405 });
      if (!read) return found.matched ? respondNotAllowed() : respondNotFound();
      const response = await renderDocument(options, runtime, {
        pathname,
        shown,
        search: target.search,
        request: current,
      });
      if (response.status === 404 && found.matched) return respondNotAllowed();
      return applyCacheControl(runtime, pathname, response);
    }

    const path = toSitePath(new URL(current.url).pathname, ctx.base) ?? shown;
    const found = await findRoute(path, current.method);
    const page = (found.handler && found.route.page?.(found.params)) ?? path;

    let passed: Response | undefined;
    const next = async (at: Request) => {
      passed = await runMiddleware(index + 1, at);
      return passed;
    };

    const out = await plugin.middleware!.handle.call(
      ctx,
      current,
      (rewrite) => {
        if (rewrite === undefined) return next(current);
        if (rewrite instanceof Request) return next(copyContext(rewrite, current));

        const [rewritten = "", query] = rewrite.split(/\?(.*)/s, 2);
        const decoded = decodePath(rewritten);
        if (decoded === undefined) {
          throw new VueshoError(`\`next("${rewrite}")\` is not a path of the site.`);
        }

        const target = new URL(current.url);
        target.pathname = toUrl(runtime, decoded);
        if (query !== undefined) target.search = query;
        return next(cloneRequest(target, current));
      },
      { page },
    );
    if (!changes) return out;

    const serializeHeaders = (response: Response) =>
      JSON.stringify(
        [...response.headers].filter(([name]) => name !== "content-length" && name !== "vary"),
      );

    const changed =
      out !== passed &&
      (!passed ||
        out.status !== passed.status ||
        serializeHeaders(out) !== serializeHeaders(passed));

    if (changed) changes(plugin.name);

    return out;
  };

  let byLanguage = false;
  const response = await runtime.run({ refresh: true, request }, async () => {
    let at = request;
    const { i18n } = ctx;

    if (
      i18n?.hideLocale === "always" &&
      isRead(request.method) &&
      !(await findRoute(shown, request.method)).handler
    ) {
      const target = new URL(request.url);
      const { lang, pathname } = parseLocale(i18n, shown);

      if (lang !== undefined) {
        // A cookie for the base path without its trailing slash reaches the root URL of the site too, like `/docs`.
        const path = ctx.base === "/" ? "/" : ctx.base.slice(0, -1);
        return new Response(null, {
          status: 302,
          headers: {
            Location: toUrl(runtime, pathname) + target.search,
            "Set-Cookie": `${i18n.cookieName ?? LANGUAGE_COOKIE}=${encodeURIComponent(lang)}; Path=${path}; SameSite=Lax`,
          },
        });
      }

      target.pathname = toUrl(runtime, ctx.localizePath(detectReaderLanguage(ctx, request), shown));
      at = cloneRequest(target, request);
      byLanguage = true;
    }

    const out = await runMiddleware(0, at).catch(async (error: unknown) => {
      if (!options.onError || !isDocument(at)) throw error;
      options.onError(error, at);

      const { pathname, search } = new URL(at.url);
      const path = toSitePath(pathname, runtime.ctx.base) ?? "/";

      try {
        return await renderDocument(options, runtime, {
          pathname: path,
          shown: path,
          search,
          request: at,
          showsError: true,
        });
      } catch (again) {
        options.onError(again, at);

        return new Response(ERROR_HTML, {
          status: 500,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
    });
    if (!runtime.content.isPrivate() || out.headers.has("Cache-Control")) return out;
    const own = copyResponse(out);
    own.headers.set("Cache-Control", "private");

    return own;
  });
  if (!byLanguage) return response;
  const out = copyResponse(response);
  varyOn(out.headers, "Cookie");
  varyOn(out.headers, "Accept-Language");

  return out;
}

/** Creates the server of a site, which answers a request the same way on a server and in a build. */
export function createFetchHandler(
  options: HandlerOptions,
): (request: Request) => Promise<Response>;
// The server entry of a built site gives `ServerOptions`, which the public signature leaves out.
export function createFetchHandler(
  options: ServerOptions,
): (request: Request) => Promise<Response> {
  const start = options.start ?? createStart(options.site, toSiteEnv(options));

  return async (request) => {
    try {
      return await answerRequest(options, await start(), toNativeRequest(request));
    } catch (error) {
      if (!options.reload || !isDocument(request)) throw error;
      console.error(error);

      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>500: Internal Server Error</title></head><body><pre>${escapeUTF8(getErrorDetail(error))}</pre><script type="module" src="${options.base ?? "/"}@vite/client"></script></body></html>`;
      return new Response(html, {
        status: 500,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
  };
}
