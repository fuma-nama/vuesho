export interface AgentPageLink {
  path: string;
  markdownUrl: string;
}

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

  path = path.replace(/[?#].*$/, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    return;
  }
  if (path.length > 1) path = path.replace(/\/$/, "");
  if (!path.startsWith("/")) path = `/${path}`;

  const basePrefix = base.slice(0, -1);
  let pathWithoutBase: string | undefined;
  if (path === basePrefix || path.startsWith(`${basePrefix}/`)) {
    pathWithoutBase = path.slice(basePrefix.length) || "/";
  }

  const candidates = absolute ? [pathWithoutBase] : [path, pathWithoutBase];
  for (const candidate of candidates) {
    if (candidate === undefined) continue;

    const page = pages.find(
      (page) =>
        decodeURIComponent(page.path) === candidate ||
        (page.markdownUrl !== undefined && decodeURIComponent(page.markdownUrl) === candidate),
    );
    if (page) return page;
  }
}
