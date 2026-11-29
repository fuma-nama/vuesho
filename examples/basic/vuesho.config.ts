import { BookOpen, Rocket } from "@lucide/vue";
import { createSite, recommendedPreset, type Source } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";
import { defineI18n } from "vuesho/i18n";
import { ogImagePlugin } from "vuesho/og";
import { blogPlugin } from "@vuesho/blog";
import { changelogPlugin } from "@vuesho/changelog";
import { feedbackPlugin } from "@vuesho/feedback";

const docs = defineDocs({ docs: { lastModified: true } });

const blog = defineCollections({ type: "doc", dir: "blog" });

const releases = [
  {
    version: "0.2.0",
    date: "2026-10-01",
    notes: "<p>Custom content sources, and the <code>build</code> hook.</p>",
  },
  { version: "0.1.0", date: "2026-09-01", notes: "<p>The first release.</p>" },
];

const changelog: Source<{
  pageData: {
    title: string;
    description: string;
    html: string;
    date: string;
    packages: Record<string, { version: string }>;
  };
  metaData: {};
}> = {
  files: releases.map(({ version, date, notes }) => ({
    type: "page",
    path: `changelog/${version}.md`,
    data: {
      title: `v${version}`,
      description: "Release notes",
      html: notes,
      date,
      packages: { vuesho: { version } },
    },
  })),
};

const i18n = defineI18n({
  languages: ["en", "cn"],
  defaultLanguage: "en",
  hideLocale: "default-locale",
});

const icons: Record<string, typeof Rocket> = { BookOpen, Rocket };

export default createSite(
  { docs: docs.toSource(), blog: blog.toSource({ baseDir: "blog" }), changelog },
  { i18n, icon: (name) => (name === undefined ? undefined : (icons[name] ?? name)) },
)
  .plugins(
    {
      name: "site:changelog",
      getPageBody(page) {
        if (page.type === "changelog") return { html: page.data.html };
      },
      // HTML is valid Markdown, so the HTML of a release is also its text in the Markdown of the page.
      getPageText(page) {
        if (page.type === "changelog") return page.data.html;
      },
      // The page of the changelog lists the releases by these dates.
      getPageCreatedAt(page) {
        if (page.type === "changelog") return new Date(page.data.date);
      },
      routes({ createApi }) {
        createApi({
          path: "/api/pages",
          GET: () => Response.json(this.getPages().map((page) => page.url)),
        });
      },
      middleware: {
        async handle(_request, next) {
          const response = await next();
          const { status, statusText, headers } = response;
          const out = new Response(response.body, { status, statusText, headers });
          out.headers.set("x-powered-by", "vuesho");
          return out;
        },
      },
      build({ files, emitFile }) {
        const pages = files.filter((file) => file.file.endsWith(".html"));
        return emitFile("build.json", JSON.stringify({ pages: pages.length }));
      },
    },
    blogPlugin({
      source: "blog",
      authors: { fuma: { name: "Fuma Nama", title: "Maintainer", url: "https://fuma-nama.dev" } },
    }),
    changelogPlugin({ source: "changelog" }),
    feedbackPlugin({
      async onPageFeedbackAction({ url, opinion, message }) {
        console.log(`[feedback] ${url}: ${opinion} ${message}`);
        return {};
      },
      async onTextFeedbackAction({ url, blockId, blockBody, message }) {
        console.log(`[feedback] ${url}#${blockId} "${blockBody}": ${message}`);
        return {};
      },
    }),
    // The font built into Takumi draws only Latin text, and a font for Chinese would come from the network, so the
    // Chinese pages have no image.
    ogImagePlugin({ filter: ({ lang }) => lang !== "cn" }),
    recommendedPreset(),
  )
  .config({
    site: {
      name: "Vuesho",
      description: "A docs site on Vue, built with Vuesho.",
      baseUrl: "https://example.com",
      git: { user: "fuma-nama", repo: "vuesho", branch: "main", dir: "examples/basic" },
      languages: { cn: { lang: "zh-CN", label: "中文" } },
    },
    ui: {
      layoutProps({ lang }) {
        return {
          links: [
            { text: lang === "cn" ? "文档" : "Docs", url: this.localizePath(lang, "/") },
            {
              text: lang === "cn" ? "版本" : "Releases",
              url: this.localizePath(lang, "/releases"),
            },
            { text: lang === "cn" ? "博客" : "Blog", url: this.localizePath(lang, "/blog") },
            { text: "About", url: "/about" },
          ],
        };
      },
      translations: { cn: { "On this page(table of contents)": "本页内容" } },
    },
  });
