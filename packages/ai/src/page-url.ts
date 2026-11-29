// Shared by the server, for `get_page` of MCP and of the chat, and by the browser, for `read_page` of WebMCP, so the
// tools read the same page for a URL.

/** A page agents read: its path without the base path, and the path of its Markdown, its `markdownUrl`. */
export interface AgentPageLink {
  path: string;
  markdownUrl: string;
}

/**
 * The page among `pages` that a URL from an agent names: an absolute URL of the site, a path with or without the base
 * path, which search results and `list_pages` leave out, or the page's `markdownUrl`.
 */
export function findPageByUrl<P extends { path: string; markdownUrl?: string }>(
  url: string,
  base: string,
  pages: readonly P[],
): P | undefined {
  let path = url;
  let absolute = false;
  if (/^[a-z][a-z\d+.-]*:/i.test(url)) {
    try {
      path = new URL(url).pathname;
      absolute = true;
    } catch {
      return;
    }
  }

  // A search result links a heading with its hash.
  path = path.replace(/[?#].*$/, "");
  try {
    path = decodeURI(path);
  } catch {
    return;
  }
  if (path.length > 1) path = path.replace(/\/$/, "");
  if (!path.startsWith("/")) path = `/${path}`;

  // The path without the base path, which an absolute URL has.
  const prefix = base.slice(0, -1);
  let inBase: string | undefined;
  if (path === prefix || path.startsWith(`${prefix}/`)) inBase = path.slice(prefix.length) || "/";

  const candidates = absolute ? [inBase] : [path, inBase];
  for (const candidate of candidates) {
    if (candidate === undefined) continue;

    const page = pages.find((page) => page.path === candidate || page.markdownUrl === candidate);
    if (page) return page;
  }
}
