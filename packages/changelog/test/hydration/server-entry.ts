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
