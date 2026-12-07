import { createSite, type PageContent, type Plugin } from "vuesho/config";
import { createContentApp, renderApps } from "@vuesho/testing/app";
import { serve } from "@vuesho/testing/serve";
import { blogPlugin } from "../../src";
import { entry } from "./entry";

const page = (path: string, data: Record<string, unknown>) => ({
  type: "page" as const,
  path,
  data: { title: path.replace(/\.md$/, ""), ...data },
});

const content: Plugin = {
  name: "content",
  getPageBody: () => ({ html: '<h2 id="intro">Intro <code>v2</code></h2><p>Welcome.</p>' }),
  getPageToc: () => [
    { title: ["Intro ", { type: "code", children: ["v2"] }], url: "#intro", depth: 2 },
  ],
  getPageCreatedAt(page) {
    const { date } = page.data as { date?: string };
    return date === undefined ? undefined : new Date(date);
  },
};

const site = createSite({
  blog: {
    baseDir: "blog",
    files: [
      page("old.md", { date: "2026-01-01", tags: ["News"], authors: ["fuma", "guest"] }),
      page("new.md", { date: "2026-02-01", tags: ["News"], image: "/cover.png" }),
    ],
  },
}).plugins(
  content,
  blogPlugin({
    source: "blog",
    authors: { fuma: { name: "Fuma Nama", title: "Maintainer", url: "https://fuma-nama.dev" } },
  }),
);
const get = serve(site);
const contentOf = async (url: string) => (await get.content(url)) as PageContent;

export const render = () =>
  renderApps({
    post: async () => createContentApp(entry, await contentOf("/blog/old")),
    index: async () => createContentApp(entry, await contentOf("/blog")),
    tags: async () => createContentApp(entry, await contentOf("/blog/tags")),
    tag: async () => createContentApp(entry, await contentOf("/blog/tags/news")),
  });
