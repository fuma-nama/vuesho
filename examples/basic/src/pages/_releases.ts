import type { MarkdownContext } from "vuesho/client";
import { getSiteContext, type SiteLang } from "vuesho/config";
import type app from "../../vuesho.config";

export interface Release {
  title: string;
  url: string;
}

export function listReleases(lang: SiteLang<typeof app>): Release[] {
  return getSiteContext<typeof app>()
    .getPages(lang)
    .flatMap((page) =>
      page.type === "changelog" ? [{ title: page.data.title, url: page.url }] : [],
    );
}

export function releasesMarkdown({ props, context }: MarkdownContext<{ releases: Release[] }>) {
  return props.releases
    .map((release) => `- [${release.title}](${context.absoluteUrl(release.url)})`)
    .join("\n");
}
