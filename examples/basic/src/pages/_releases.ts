import type { MarkdownContext } from "vuesho/client";
import { getSiteContext, type SiteLang } from "vuesho/config";
import type app from "../../vuesho.config";

export interface Release {
  title: string;
  url: string;
}

/** Lists the pages of the `changelog` source of `vuesho.config.ts` in a language. */
export function listReleases(lang: SiteLang<typeof app>): Release[] {
  return getSiteContext<typeof app>()
    .getPages(lang)
    .flatMap((page) =>
      page.type === "changelog" ? [{ title: page.data.title, url: page.url }] : [],
    );
}

/** The Markdown form of the page: the releases as a list, linking to their pages with the base path. */
export function releasesMarkdown({ props, context }: MarkdownContext<{ releases: Release[] }>) {
  return props.releases
    .map((release) => `- [${release.title}](${context.absoluteUrl(release.url)})`)
    .join("\n");
}
