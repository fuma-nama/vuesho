import { expect, test } from "vitest";
import { createSite, type AppShape, type Plugin } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { changelogPlugin } from "../src";
import { serve } from "@vuesho/testing/serve";

// The page of the changelog as its route answers, with the entries of the pages of its sources.

const page = (path: string, data: Record<string, unknown> = {}) => ({
  type: "page" as const,
  path,
  data: { title: path.replace(/\.md$/, ""), ...data },
});

/** The pages of the sources of these tests have their content and their date in their data. */
const content: Plugin = {
  name: "content",
  getPageBody: () => ({ html: "<p>Notes.</p>" }),
  getPageCreatedAt(page) {
    const { date } = page.data as { date?: string };
    return date === undefined ? undefined : new Date(date);
  },
};

function site(
  options: Partial<Parameters<typeof changelogPlugin<AppShape, "changelog" | "releases">>[0]> = {},
  sources: { changelog?: object[]; dynamic?: boolean } = {},
) {
  const files = (sources.changelog ?? [
    page("a.md", {
      date: "2026-01-01",
      description: "First",
      packages: { vuesho: { version: "1.0.0" }, "@vuesho/blog": { version: "0.1.0" } },
    }),
    page("b.md", { date: "2026-02-01", packages: { vuesho: { version: "1.1.0" } } }),
    page("c.md"),
  ]) as ReturnType<typeof page>[];
  const app = createSite({
    docs: { files: [page("index.md")] },
    changelog: sources.dynamic
      ? { baseDir: "changelog", files: () => files, staleTime: 60_000 }
      : { baseDir: "changelog", files },
    releases: { baseDir: "releases", files: [page("r.md", { date: "2026-03-01" })] },
  }).plugins(content, changelogPlugin({ source: "changelog", ...options }));
  return serve(app);
}

const contentOf = (get: ReturnType<typeof site>, url: string) => get.content(url);

test("the page of the changelog lists the entries of its sources newest first, with their packages", async () => {
  const before = Date.now();
  const own = await contentOf(site(), "/changelog");
  expect(own).toMatchObject({
    kind: "view",
    type: "changelog.index",
    pageData: { title: "Changelog" },
  });
  const entries = own?.kind === "view" ? (own.props.entries as { date: string }[]) : [];
  // An entry without a date comes first, at the time of the render.
  expect(Date.parse(entries[0]!.date)).toBeGreaterThanOrEqual(before);
  expect(entries).toEqual([
    { id: "/changelog/c", title: "c", date: entries[0]!.date, versions: [], url: "/changelog/c" },
    {
      id: "/changelog/b",
      title: "b",
      date: "2026-02-01T00:00:00.000Z",
      versions: [{ name: "vuesho", version: "1.1.0" }],
      url: "/changelog/b",
    },
    {
      id: "/changelog/a",
      title: "a",
      description: "First",
      date: "2026-01-01T00:00:00.000Z",
      versions: [
        { name: "@vuesho/blog", version: "0.1.0" },
        { name: "vuesho", version: "1.0.0" },
      ],
      url: "/changelog/a",
    },
  ]);
  // The content of each entry comes with the page, by the `id` of the entry.
  const notes = { params: {}, body: { html: "<p>Notes.</p>" } };
  expect(own?.kind === "view" && own.contentOf).toEqual({
    "/changelog/a": { url: "/changelog/a", ...notes },
    "/changelog/b": { url: "/changelog/b", ...notes },
    "/changelog/c": { url: "/changelog/c", ...notes },
  });
});

test("`source` takes several keys, and `paths.index` moves or removes the page", async () => {
  const both = await contentOf(site({ source: ["changelog", "releases"] }), "/changelog");
  expect(
    both?.kind === "view" && (both.props.entries as { id: string }[]).map((entry) => entry.id),
  ).toEqual(["/changelog/c", "/releases/r", "/changelog/b", "/changelog/a"]);
  expect(
    await contentOf(site({ paths: { index: "/releases-all" } }), "/releases-all"),
  ).toMatchObject({
    type: "changelog.index",
  });
  const none = site({ paths: { index: false } });
  expect(await contentOf(none, "/changelog")).toBeUndefined();
});

test("the page renders on demand when a source of the changelog is dynamic", async () => {
  expect((await site().build()).paths).toContain("/changelog");
  expect((await site({}, { dynamic: true }).build()).paths).not.toContain("/changelog");
});

test("each language has its page, with the entries of that language", async () => {
  const app = createSite(
    {
      changelog: {
        baseDir: "changelog",
        files: [page("a.md", { date: "2026-01-01" }), page("b.cn.md", { date: "2026-02-01" })],
      },
    },
    { i18n: defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" }) },
  ).plugins(content, changelogPlugin({ source: "changelog" }));
  const get = serve(app);
  const urls = async (path: string) => {
    const own = await contentOf(get, path);
    return own?.kind === "view"
      ? (own.props.entries as { url: string }[]).map((entry) => entry.url)
      : [];
  };
  expect(await urls("/en/changelog")).toEqual(["/en/changelog/a"]);
  // A page without a translation shows the page of the default language.
  expect(await urls("/cn/changelog")).toEqual(["/cn/changelog/b", "/cn/changelog/a"]);
});

test("a page whose source gives `packages` of another shape fails, naming it", async () => {
  const get = site({}, { changelog: [page("bad.md", { packages: { vuesho: "1.0.0" } })] });
  // The site validates the fields of the plugins in the pages of every source.
  await expect(get.content("/changelog")).rejects.toThrow(
    "bad.md doesn't match the frontmatter fields of the plugins:\n  - packages: expected an object of the versions of packages",
  );
});
