import type { NitroAppPlugin } from "nitro/types";
import generatedPages from "virtual:vuesho/build/generated-pages";
import { toSitePath, toSiteUrl } from "../routes/paths";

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

    const { headers } = event.res;
    const servedByStaticHandler = headers.has("ETag");
    if (!servedByStaticHandler) return result;

    const { pathname, search } = event.url;
    const outputFile = toSitePath(pathname, base)?.slice(1);
    const page =
      outputFile === undefined
        ? undefined
        : (pages.get(outputFile) ??
          pages.get(outputFile ? `${outputFile}/index.html` : "index.html"));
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
