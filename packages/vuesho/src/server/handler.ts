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

// The options that the server entry passes besides `HandlerOptions`, from its build: the start of the site, and what
// only the server reads.
export interface ServerOptions extends HandlerOptions, Omit<SiteEnv, "assets" | "builtIn"> {
  // The browser build, whose files a page links.
  assets?: ClientBuild;
  // The start of the site, which a server entry shares between its handler and its build. Without it, each makes its
  // own.
  start?: () => Promise<Runtime>;
  // On a static output whose host reads no route rules, the targets of the redirect rules of exact paths.
  redirects?: Readonly<Record<string, string>>;
  // Reports an error that failed a request for a document, which the server then answers with the page of an error.
  // Without it, as in development and in the build, the error fails the request.
  onError?: (error: unknown, request: Request) => void;
}

const toUrl = (runtime: Runtime, path: string) =>
  toSiteUrl(runtime.ctx.base, path, runtime.trailingSlash);

/** What a site starts with on a server: its options, with the plugins that every site has. */
export const toSiteEnv = (options: ServerOptions): SiteEnv => ({
  ...options,
  // The body, the table of contents and the search data of a page of Markdown, the data of each page for the app,
  // and the head tags and layout props of the site, which a site with only its pages needs.
  builtIn: [markdownPlugin(), pagesPlugin(), sitePlugin()],
});

// A response rendered on demand from a content page gets the `Cache-Control` of its source, unless it has one. On a
// site with an audience, a copy a cache may keep varies with `Cookie`, so no cache gives it to a reader with an
// audience, while a cache that keeps no response varying with `Cookie`, like the CDN of Vercel, keeps none.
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

  if (control !== "private" && runtime.content.audienceKeys.length > 0)
    varyOn(out.headers, "Cookie");

  return out;
}

/** The route of a path of the site for a method, found once per request. */
type RouteOf = (path: string, method: string) => ReturnType<Runtime["routes"]["find"]>;

// The build gives this with a request, to learn each plugin whose middleware changed the response.
export type MiddlewareChanges = (plugin: string) => void;

const ERROR_HTML =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><title>500: Internal Server Error</title></head><body><h1>500</h1><p>Internal Server Error</p></body></html>';

/** Whether a request reads what a path has, which a page or a file answers. */
const isRead = (method: string) => method === "GET" || method === "HEAD";

// A reader who opens a page that fails gets the page of an error of the theme, around which the app works, and plain
// HTML when that page fails too. A request for something else, like the data of a page, keeps the error, which Nitro
// answers as JSON. The error page is rendered after the middleware, so a middleware that catches the error sees it.
const isDocument = ({ method, headers }: Request) =>
  isRead(method) && (headers.get("Accept") ?? "").includes("text/html");

/** Answers a request with a started site, the same way on a server and in a build. */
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

  // A path has one URL, so another spelling of it redirects there, and middleware and routes see that form only.
  const canonical = toUrl(runtime, shown);
  if (canonical !== url.pathname) {
    if (isRead(request.method)) {
      return new Response(null, { status: 308, headers: { Location: canonical + url.search } });
    }

    url.pathname = canonical;
    request = cloneRequest(url, request);
  }

  // A middleware, the language of the URL and the answer read the route of a path, which reads the content.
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

    // After the middleware, a route or a page answers.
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

      // A route matches the path for other methods only, and no page is there.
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

    // A route that follows a page gives the middleware that page.
    const path = toSitePath(new URL(current.url).pathname, ctx.base) ?? shown;
    const found = await findRoute(path, current.method);
    const page = (found.handler && found.route.page?.(found.params)) ?? path;

    // What the next middleware, or the answer, responded, to tell whether this middleware changed it.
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

        // A path of the site with its query.
        const [rewritten = "", query] = rewrite.split(/\?(.*)/s, 2);
        const decoded = decodePath(rewritten);
        if (decoded === undefined)
          throw new VueshoError(`\`next("${rewrite}")\` is not a path of the site.`);

        const target = new URL(current.url);
        target.pathname = toUrl(runtime, decoded);
        if (query !== undefined) target.search = query;
        return next(cloneRequest(target, current));
      },
      { page },
    );
    if (!changes) return out;

    // A static host serves the file of a path to every request of it, so a middleware that passed the response on, or
    // changed only its body, needs no server, while one that answered without `next()`, or changed the status or a
    // header, did what the file can't keep. `Content-Length` follows the body, and `Vary` keeps forms apart, which a
    // file isn't.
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

  // Every read of the content during the request sees it as it was when the request started, in its audience, the
  // language of its URL included.
  let byLanguage = false;
  const response = await runtime.run({ refresh: true, request }, async () => {
    // With `hideLocale: "always"`, a URL with a prefix redirects to the one without it and sets the language in the
    // cookie that the one without it reads, which shows the path of the page in the reader's language. A route keeps
    // its path, so the files of a language, like its `llms.txt`, keep their prefix.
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

      // The page of an error, at the path of the request.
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
    // The response to a request with a cookie of an audience is private, unless it sets its own `Cache-Control`.
    if (!runtime.content.isPrivate() || out.headers.has("Cache-Control")) return out;
    const own = copyResponse(out);
    own.headers.set("Cache-Control", "private");

    return own;
  });
  if (!byLanguage) return response;
  // The page of a URL without a language follows the reader's cookie and languages.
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
      // In development, a document that fails, like on content that fails to parse, loads Vite's client, so the reload
      // that a fix of the file sends reaches it.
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
