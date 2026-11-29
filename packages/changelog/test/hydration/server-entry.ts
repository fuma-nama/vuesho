// The global setup loads this with `ssrLoadModule()`. The server of a site with a changelog sends its page, and its app
// renders it with the theme of the changelog, from the `.vue` files compiled for the server.
import { createSite, type PageContent, type Plugin } from "vuesho/config";
import {
  createContentPage,
  createContentApp,
  createTestApp,
  renderApps,
} from "@vuesho/testing/app";
import { serve } from "@vuesho/testing/serve";
import { changelogPlugin } from "../../src";
import { entry, releasesSite } from "./entry";

const content: Plugin = {
  name: "content",
  getPageBody: (page) => ({ html: `<p class="notes">Notes of ${page.data.title}.</p>` }),
  getPageCreatedAt(page) {
    const { date } = page.data as { date?: string };
    return date === undefined ? undefined : new Date(date);
  },
};

// Twelve releases, two more than the first page of the timeline shows.
const files = Array.from({ length: 12 }, (_, i) => ({
  type: "page" as const,
  path: `v${i}.md`,
  data: {
    title: `v${i}`,
    date: new Date(Date.UTC(2026, 0, 1 + i * 20)).toISOString(),
    packages: { [i % 2 === 0 ? "vuesho" : "@vuesho/blog"]: { version: `1.${i}.0` } },
  },
}));

const site = createSite({ changelog: { baseDir: "changelog", files } }).plugins(
  content,
  changelogPlugin({ source: "changelog" }),
);
const get = serve(site);
const contentOf = async (url: string) => (await get.content(url)) as PageContent;

export const render = () =>
  renderApps({
    // The content of each entry comes with the page, in `contentOf` of its view.
    changelog: async () => createContentApp(entry, await contentOf("/changelog")),
    releases: async () =>
      createTestApp(
        releasesSite,
        createContentPage({
          kind: "content",
          url: "/releases",
          pageData: { title: "Releases" },
          params: {},
          data: {},
          toc: [],
        }),
      ),
  });
