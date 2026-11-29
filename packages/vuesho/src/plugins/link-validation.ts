import type { Context } from "../site/context";
import type { AppShape, BuildFile, Plugin } from "../site/plugin";
import { decodePath, isExternalHref, normalizeUrlPath } from "../routes/paths";
import type { Awaitable } from "../site/types";
import { VueshoError } from "../site/error";
import { listServedPaths } from "../routes/paths";
import { extractLinks } from "../server/html-links";

/** A link of a generated page, as `ignore` receives it. */
export interface CheckedLink {
  /** The `href` as the page has it. */
  href: string;
  /**
   * The path of the site it leads to, without the base path, the query and the hash. A link to another site has none.
   */
  path?: string;
  /** The path of the page the link is on. */
  page: string;
}

/** A link that leads nowhere. */
export interface DeadLink {
  /** The path of the page the link is on. */
  page: string;
  /** The page's source file, from `getPageFile()`, with the lines of the link, like `content/intro.md:12`. */
  file?: string;
  /** The `href` as the page has it. */
  href: string;
  /**
   * `not-found`: no page or file is at its path. `anchor`: its page has no element with the id of its hash.
   * `localhost`: the URL points to the computer it was written on. `external`: the `external` option said it is dead.
   */
  reason: "not-found" | "anchor" | "localhost" | "external";
}

export interface LinkValidationOptions<C extends AppShape = AppShape> {
  /** Returns `true` to skip a link. */
  ignore?: (this: Context<C>, link: CheckedLink) => boolean;
  /** Tells whether a URL of another site is alive. Without it, links to other sites are not checked. */
  external?: (this: Context<C>, url: URL) => Awaitable<boolean>;
  /** Handles the dead links. By default, the build fails with one error that lists them. */
  report?: (this: Context<C>, links: DeadLink[]) => Awaitable<void>;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Links are resolved against a placeholder origin, since only their path is read.
const ORIGIN = "http://localhost";

const FIX: Record<DeadLink["reason"], string> = {
  "not-found": "link to a page or a file of the site, with its path written without the base path",
  anchor: "link to the id of an element of the page, like a heading",
  localhost: "link to the deployed site",
  external: "link to a URL that is alive",
};

/** Checks the links of the generated pages once the build is complete. Dead links fail the build, or go to `report`. */
export function linkValidationPlugin<C extends AppShape = AppShape>(
  options: LinkValidationOptions<NoInfer<C>> = {},
): Plugin<C> {
  const { ignore, external, report } = options;

  return {
    name: "link-validation",
    async build({ files }) {
      const served = new Map<string, BuildFile>();
      for (const file of files) {
        for (const path of listServedPaths(file.file)) served.set(path, file);
      }

      // The anchors of the pages, and of another HTML file once a link names one of its elements.
      const anchors = new Map<string, Promise<Set<string>>>();

      // Each generated page is read once, for its links and its anchors, in the order of its path. A file of HTML without
      // a page at its path, like the not found page, which a host serves at any URL, or a redirect, isn't checked.
      const links = new Map<string, { href: string; page: string }>();
      const pages = files
        .filter((file) => file.file.endsWith(".html") && this.getPageRender(file.path))
        .sort((a, b) => {
          if (a.path === b.path) return 0;
          return a.path < b.path ? -1 : 1;
        });

      for (const file of pages) {
        const own = new Set<string>();
        for (const href of extractLinks(await file.bytes(), own)) {
          links.set(`${file.path}\n${href}`, { href, page: file.path });
        }

        anchors.set(file.file, Promise.resolve(own));
      }

      const alive = new Map<string, Promise<boolean>>();
      const targets = new Map<string, { url: URL; path?: string }>();
      // Each link of a page is checked once, and all in parallel, since `external` may request each URL.
      const checked = [...links.values()];
      const reasons = await Promise.all(
        checked.map(async (link): Promise<DeadLink["reason"] | undefined> => {
          const href = link.href.trim();
          const { page } = link;

          if (isExternalHref(href)) {
            const url = URL.parse(href, ORIGIN);
            if (!url) return;

            // Links like `mailto:` and `tel:` lead to no page, so they are not checked.
            if (url.protocol !== "http:" && url.protocol !== "https:") return;
            if (ignore?.call(this, { href, page })) return;
            if (LOCAL_HOSTS.has(url.hostname)) return "localhost";
            if (!external) return;

            let found = alive.get(url.href);
            if (!found) {
              found = Promise.resolve(external.call(this, url));
              alive.set(url.href, found);
            }

            return (await found) ? undefined : "external";
          }

          // A link from the root, like one of the sidebar, leads to the same place from every page.
          const fromRoot = href.startsWith("/") && !href.startsWith("//");
          let target = fromRoot ? targets.get(href) : undefined;
          if (!target) {
            const url = new URL(href, ORIGIN + this.addBasePath(page));
            const { base } = this;
            const inside =
              url.pathname === base.slice(0, -1) || url.pathname.startsWith(base)
                ? decodePath(url.pathname.slice(base.length - 1))
                : undefined;

            target = { url, path: inside === undefined ? undefined : normalizeUrlPath(inside) };
            if (fromRoot) targets.set(href, target);
          }

          const { url, path } = target;
          if (ignore?.call(this, { href, path, page })) return;

          const file = path === undefined ? undefined : served.get(path);
          if (!file) {
            // A page that renders on demand has no file.
            const onDemand = path !== undefined && this.getPageRender(path) === "dynamic";
            return onDemand ? undefined : "not-found";
          }

          // `#top` and an empty hash scroll to the top, and a text fragment (`:~:`) finds text, not an element.
          let hash = url.hash.slice(1).split(":~:")[0]!;

          try {
            hash = decodeURIComponent(hash);
          } catch {
            // A malformed escape stays as written.
          }

          if (!hash || hash.toLowerCase() === "top" || !file.file.endsWith(".html")) return;

          // The anchors of another HTML file are read once a link names one of its elements.
          let found = anchors.get(file.file);
          if (!found) {
            const own = new Set<string>();
            found = file.bytes().then((html) => {
              extractLinks(html, own);
              return own;
            });

            anchors.set(file.file, found);
          }

          return (await found).has(hash) ? undefined : "anchor";
        }),
      );

      const dead: DeadLink[] = [];
      for (const [i, { href, page }] of checked.entries()) {
        const reason = reasons[i];
        if (reason) dead.push({ page, href, reason });
      }

      // The file and the lines of each dead link. The source is read by the page's `absolutePath`, so the build can run
      // from any folder.
      const { readFile } = await import("node:fs/promises");
      const sources = new Map<string, Promise<string[]>>();

      for (const link of dead) {
        const page = this.getPage(link.page);
        const file = page && (await this.getPageFile(page));
        if (!file) continue;

        const path = page.absolutePath;
        if (path === undefined) {
          link.file = file;
          continue;
        }

        if (!sources.has(path)) {
          const read = readFile(path, "utf8").then(
            (text) => text.split("\n"),
            (cause: NodeJS.ErrnoException) => {
              throw new VueshoError(
                `The page "${link.page}" has the file "${file}", whose \`absolutePath\` "${path}" can't be read to find the lines of its dead links: give the page the absolute path of its file in \`absolutePath\`, or leave it out.`,
                { code: cause.code, cause },
              );
            },
          );
          sources.set(path, read);
        }

        // The source can write a link of the site without the base path.
        const hrefs = [link.href];

        if (link.href.startsWith(this.base) && this.base !== "/")
          hrefs.push(`/${link.href.slice(this.base.length)}`);

        // A line has the link where an href in it ends as a URL ends.
        const hasLink = (line: string) => {
          for (const href of hrefs) {
            for (let at = line.indexOf(href); at >= 0; at = line.indexOf(href, at + 1)) {
              const next = line[at + href.length];
              if (next === undefined || /[)"'#?>\s]/.test(next)) return true;
            }
          }

          return false;
        };

        const lines: number[] = [];
        for (const [index, line] of (await sources.get(path)!).entries()) {
          if (hasLink(line)) lines.push(index + 1);
        }

        link.file = lines.length > 0 ? `${file}:${lines.join(",")}` : file;
      }

      if (report) return report.call(this, dead);
      if (dead.length === 0) return;

      const lines = dead.map(
        ({ page, file, href, reason }) =>
          `- "${href}" on "${page}"${file ? ` (${file})` : ""}: ${reason}, ${FIX[reason]}`,
      );
      throw new VueshoError(
        `${dead.length} dead link${dead.length > 1 ? "s" : ""}:\n${lines.join("\n")}\nOr skip a link with \`ignore\` of \`linkValidationPlugin()\`, in \`recommendedPreset({ linkValidation })\`.`,
      );
    },
  };
}
