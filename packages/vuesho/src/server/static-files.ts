import type { NitroAppPlugin } from "nitro/types";
import generatedPages from "virtual:vuesho/build/generated-pages";
import { toSitePath, toSiteUrl } from "../routes/paths";

// A pathname with each segment escaped as the URL of a page escapes it.
const encodeSegments = (pathname: string) =>
  pathname
    .split("/")
    .map((segment) => encodeURIComponent(decodeURIComponent(segment)))
    .join("/");

// The headers of the file that the static handler sets on the response of the event, which h3 merges into the response
// a middleware returns.
const FILE_HEADERS = [
  "Content-Type",
  "Content-Length",
  "Content-Encoding",
  "ETag",
  "Last-Modified",
];

/**
 * Serves the files of the output as the site serves its pages, on a preset whose server serves them itself, like
 * `node-server`, where Nitro's static handler answers a file before the site's server (`server/negotiation.ts`):
 *
 * - A page generated at another spelling of its URL, like `/guide/`, `/guide/index.html` or `/guide.html` for `/guide`,
 *   redirects to the URL of the page, as the site's server does for a page it renders, so a page has one URL. The
 *   static handler finds the file at the path or at its `index.html`, and only a file the build generated for a page
 *   redirects: a file of `public/` keeps its URLs, and a path without a file goes on to the route rules and to the
 *   site's server.
 * - A file without its own `Cache-Control`, like the HTML of a page and the data the browser loads for it, whose names
 *   have no hash, is revalidated on each use, so a browser never reuses one of an older build by heuristic. The files
 *   with a hash in their names have rules of their own, and a rule of the site wins.
 */
const plugin: NitroAppPlugin = (nitroApp) => {
  const base = import.meta.env.BASE_URL;
  const trailingSlash = import.meta.env.VUESHO_TRAILING_SLASH;
  const pages = new Map(Object.entries(generatedPages));

  // Nitro documents a plugin's middleware at the front of `~middleware` as running before its own
  // (https://nitro.build/docs/plugins).
  nitroApp.h3!["~middleware"].unshift(async (event, next) => {
    const { method } = event.req;
    if (method !== "GET" && method !== "HEAD") return next();

    const result = await next();

    // The static handler sets the `ETag` of the file it serves on the response of the event, where a response of the
    // site's server, like a page rendered on demand, keeps its own headers.
    const { headers } = event.res;
    if (!headers.has("ETag")) return result;

    const { pathname, search } = event.url;
    const shown = toSitePath(pathname, base);
    const file = shown?.slice(1);
    const page =
      file === undefined
        ? undefined
        : (pages.get(file) ?? pages.get(file ? `${file}/index.html` : "index.html"));
    const canonical = page === undefined ? undefined : toSiteUrl(base, page, trailingSlash);

    // h3 unescapes a character that a path may hold, like `@`, which the URL of a page escapes.
    if (canonical !== undefined && canonical !== encodeSegments(pathname)) {
      for (const name of FILE_HEADERS) headers.delete(name);
      return new Response(null, { status: 308, headers: { Location: canonical + search } });
    }

    if (!headers.has("Cache-Control")) {
      headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    }

    return result;
  });
};

export default plugin;
