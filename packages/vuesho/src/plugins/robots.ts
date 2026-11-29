import type { AppShape, Plugin } from "../site/plugin";
import { encodePath } from "../routes/paths";
import { toFullUrl } from "./site-files";

/**
 * A group of `robots.txt`: the crawlers it applies to, and the paths they may and may not crawl.
 *
 * @see https://developers.google.com/search/docs/crawling-indexing/robots/create-robots-txt
 */
export interface RobotsRule {
  /** The crawlers, by user agent name. @defaultValue "*" */
  userAgent?: string | string[];
  /** Paths without the base path, which the file adds. `*` and `$` are wildcards. */
  allow?: string | string[];
  /** Paths without the base path, which the file adds. `*` and `$` are wildcards. */
  disallow?: string | string[];
  /** The seconds a crawler waits between requests. Only some crawlers read it. */
  crawlDelay?: number;
}

export interface RobotsOptions {
  /** The file's path. Crawlers only read `/robots.txt` at a domain's root. @defaultValue "/robots.txt" */
  path?: string;
  /** @defaultValue [{ userAgent: "*", allow: "/" }] */
  rules?: RobotsRule[];
  /**
   * The sitemap, as a site path or a full URL, or `false` for none. The file lists it by full URL, so a path is only
   * listed when `site.baseUrl` is set.
   */
  sitemap?: string | false;
  /** Text added at the end of the file, like a directive without an option. */
  additionalContent?: string;
}

// The wildcards of a rule's path must stay unencoded.
function encodeRulePath(base: string, path: string): string {
  if (!path.startsWith("/")) return path;
  return (
    base +
    path
      .slice(1)
      .split(/([*$])/)
      .map((part, i) => (i % 2 === 1 ? part : encodePath(part)))
      .join("")
  );
}

/** Generates `/robots.txt` at build time, with a group per rule and then the sitemap. */
export function robotsPlugin<C extends AppShape = AppShape>({
  path = "/robots.txt",
  rules = [{ userAgent: "*", allow: "/" }],
  sitemap,
  additionalContent,
}: RobotsOptions = {}): Plugin<C> {
  return {
    name: "robots",
    routes({ createApi }) {
      createApi({
        path,
        render: "static",
        GET: () => {
          const formatLine = (name: string, value: string) =>
            value ? `${name}: ${value}` : `${name}:`;
          const sections = rules.map((rule) => {
            const lines = [rule.userAgent ?? "*"]
              .flat()
              .map((agent) => formatLine("User-agent", agent));

            for (const path of [rule.allow ?? []].flat()) {
              lines.push(formatLine("Allow", encodeRulePath(this.base, path)));
            }

            for (const path of [rule.disallow ?? []].flat()) {
              lines.push(formatLine("Disallow", encodeRulePath(this.base, path)));
            }

            if (rule.crawlDelay !== undefined) lines.push(`Crawl-delay: ${rule.crawlDelay}`);

            return lines.join("\n");
          });

          // A sitemap must be a full URL, so a path is listed only when `site.baseUrl` makes it one.
          const url = sitemap && toFullUrl(this, sitemap);
          if (url && URL.canParse(url)) sections.push(`Sitemap: ${url}`);
          if (additionalContent) sections.push(additionalContent.trim());

          return new Response(`${sections.join("\n\n")}\n`, {
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        },
      });
    },
  };
}
