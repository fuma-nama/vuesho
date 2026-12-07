export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// The path is set rather than resolved, since `new URL()` reads a path that starts with `//` as another host.
export function withPath(origin: string, pathname: string, search: string): URL {
  const url = new URL(origin);
  url.pathname = pathname;
  url.search = search;

  return url;
}

export function splitPath(href: string): [pathname: string, rest: string] {
  const at = href.search(/[?#]/);
  return at < 0 ? [href, ""] : [href.slice(0, at), href.slice(at)];
}

// A path of the site keeps `%`, `?` and `#` escaped, which a link would read as an escape, a query or a hash, so a page
// `c#.md` has the path `/c%23` and a path of the site is a link as it is.
export const escapeSitePath = (name: string) => name.replace(/[%?#]/g, encodeURIComponent);

export const unescapeSitePath = (path: string) => decodeURIComponent(path);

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
    segments.push(escapeSitePath(decoded));
  }

  return `/${segments.join("/")}`;
}

export function encodePath(path: string): string {
  return path
    .split("/")
    .map((segment) => encodeURIComponent(segment).replace(/%25(25|3F|23)/g, "%$1"))
    .join("/");
}

export function isExternalHref(href: string): boolean {
  return /^([a-z][a-z\d+.-]*:|\/\/)/i.test(href);
}

export function classifyUrl(url: string): "external" | "site" | "file" {
  if (!url || url.startsWith("#") || isExternalHref(url)) return "external";
  return url.startsWith("/") ? "site" : "file";
}

export function applyTrailingSlash(pathname: string, trailingSlash: boolean | undefined): string {
  if (!trailingSlash || pathname.endsWith("/") || /\/[^/]+\.\w+$/.test(pathname)) return pathname;
  return `${pathname}/`;
}

export const toSiteUrl = (base: string, path: string, trailingSlash?: boolean) =>
  base + applyTrailingSlash(encodePath(path), trailingSlash).slice(1);

export function toSitePath(pathname: string, base: string): string | undefined {
  const prefix = base.slice(0, -1);
  if (pathname === prefix) return "/";
  if (pathname.startsWith(base)) return decodePath(pathname.slice(prefix.length));
}

export function joinBase(base: string, href: string, trailingSlash?: boolean): string {
  if (classifyUrl(href) !== "site") return href;

  const [pathname, rest] = splitPath(href);

  return toSiteUrl(base, pathname, trailingSlash) + rest;
}

// Vue renders an `href` as it is, so a `javascript:` link from content could run a script.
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

export function listServedPaths(file: string): string[] {
  const own = `/${file}`;
  const page = /^(?:(.*)\/)?index\.html$/.exec(file);
  if (page) return [own, `/${page[1] ?? ""}`];
  return file.endsWith(".html") ? [own, own.slice(0, -5)] : [own];
}

export const isNotAPage = (name: string) => name.startsWith("_");

export const isPageFile = (file: string) =>
  file.endsWith(".vue") && !file.split("/").some(isNotAPage);

export const PAGES_DIR = "src/pages";

export function toRoutePath(file: string): string {
  return `/${file.replace(/\.vue$/, "").replace(/(^|\/)index$/, "")}`;
}

export function parseParamNames(relative: string): string[] {
  const names = new Set<string>();

  for (const segment of relative.split(/[\\/]/)) {
    const name = /^\[([^\]/]+)\]/.exec(segment)?.[1];
    if (name !== undefined) names.add(name);
  }

  return [...names];
}
