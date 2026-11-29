/** Escapes text for a regular expression, `/` included, for an expression written between slashes. */
export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * A path and a query at an origin. The path is set rather than resolved, since `new URL()` reads a path that starts with
 * `//`, like `/a/..//host/x` once a URL normalizes it, as a URL of another host.
 */
export function withPath(origin: string, pathname: string, search: string): URL {
  const url = new URL(origin);
  url.pathname = pathname;
  url.search = search;

  return url;
}

/** A link as its path and the rest, its query and its hash: `/a?b#c` is `["/a", "?b#c"]`. */
export function splitPath(href: string): [pathname: string, rest: string] {
  const at = href.search(/[?#]/);
  return at < 0 ? [href, ""] : [href.slice(0, at), href.slice(at)];
}

// A path inside the site is decoded once, where a URL comes in (`decodePath()`), and encoded where it leaves as a URL.

/** A path of the site without repeated or trailing slashes, like `/a/b` for `/a//b/`. */
export function normalizeUrlPath(path: string): string {
  return path.replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
}

// None for a path that can't name a page: one with a malformed escape, or with an encoded separator like `%2F`, which
// would reach one page by two paths.
export function decodePath(pathname: string): string | undefined {
  const segments: string[] = [];

  for (const segment of pathname.split("/")) {
    if (!segment) continue;
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return;
    }
    if (/[/\\]/.test(decoded)) return;
    segments.push(decoded);
  }

  return `/${segments.join("/")}`;
}

export function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export function isExternalHref(href: string): boolean {
  return /^([a-z][a-z\d+.-]*:|\/\/)/i.test(href);
}

export function classifyUrl(url: string): "external" | "site" | "file" {
  if (!url || url.startsWith("#") || isExternalHref(url)) return "external";
  return url.startsWith("/") ? "site" : "file";
}

// With `trailingSlash`, a path ends with `/` unless its last segment has a file extension, since a link can't tell a
// page from a route. It is `trailingSlash: "always"` of Astro, whose `hasFileExtension()` of
// `@astrojs/internal-helpers` reads an extension the same way, so `/v1.2` keeps its URL.
export function applyTrailingSlash(pathname: string, trailingSlash: boolean | undefined): string {
  if (!trailingSlash || pathname.endsWith("/") || /\/[^/]+\.\w+$/.test(pathname)) return pathname;
  return `${pathname}/`;
}

/** The URL of a decoded path of the site, with the base path. */
export const toSiteUrl = (base: string, path: string, trailingSlash?: boolean) =>
  base + applyTrailingSlash(encodePath(path), trailingSlash).slice(1);

/** The decoded path of the site at the pathname of a URL, or none outside the base path. */
export function toSitePath(pathname: string, base: string): string | undefined {
  const prefix = base.slice(0, -1);
  if (pathname === prefix) return "/";
  if (pathname.startsWith(base)) return decodePath(pathname.slice(prefix.length));
}

/** A link with the base path, like `addBasePath()` of `vuesho/client`, where a full URL or a hash stays as it is. */
export function joinBase(base: string, href: string, trailingSlash?: boolean): string {
  if (classifyUrl(href) !== "site") return href;

  const [pathname, rest] = splitPath(href);

  return toSiteUrl(base, pathname, trailingSlash) + rest;
}

// A link from content, like one of a remote source, could run a script with `javascript:`, and Vue renders an `href` as
// it is, so only a path, a hash, or a URL of the web or of mail and phone apps stays.
export function sanitizeHref(href: string): string | undefined {
  // Browsers skip white space and control characters before a scheme and inside it.
  // oxlint-disable-next-line no-control-regex
  const scheme = /^[\s\u0000-\u001f]*([a-z][a-z0-9+.\-\s]*):/i.exec(href)?.[1];
  if (scheme === undefined) return href;

  return /^(https?|mailto|tel)$/i.test(scheme.replace(/\s/g, "")) ? href : undefined;
}

export function toReservedPath(path: string): string {
  return `/_vuesho${path}`;
}

/**
 * A static host serves a file at its own path, and serves `x/index.html` or `x.html` at `/x` too. The build writes a
 * page as one of these, following Nitro's `prerender.autoSubfolderIndex`.
 */
export function listServedPaths(file: string): string[] {
  const own = `/${file}`;
  const page = /^(?:(.*)\/)?index\.html$/.exec(file);
  if (page) return [own, `/${page[1] ?? ""}`];
  return file.endsWith(".html") ? [own, own.slice(0, -5)] : [own];
}

/** A file or a folder whose name starts with `_` is no page, like a file that pages include. */
export const isNotAPage = (name: string) => name.startsWith("_");

/** Whether a file of the folder of custom pages, by its path from the folder, is a page. */
export const isPageFile = (file: string) =>
  file.endsWith(".vue") && !file.split("/").some(isNotAPage);

/** The folder of custom pages, from the root of a project. */
export const PAGES_DIR = "src/pages";

/** The route path of a page file, from the folder of pages, like `/blog/[slug]` of `blog/[slug].vue`. */
export function toRoutePath(file: string): string {
  return `/${file.replace(/\.vue$/, "").replace(/(^|\/)index$/, "")}`;
}

/** The names of the params of a file's path from its folder of content, from its `[param]` segments, each once. */
export function parseParamNames(relative: string): string[] {
  const names = new Set<string>();

  for (const segment of relative.split(/[\\/]/)) {
    const name = /^\[([^\]/]+)\]/.exec(segment)?.[1];
    if (name !== undefined) names.add(name);
  }

  return [...names];
}
