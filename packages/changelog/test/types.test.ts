import { expectTypeOf, test } from "vitest";
import { h } from "vue";
import type { PageOf, PluginTheme } from "vuesho/client";
import { createSite, type PageData } from "vuesho/config";
import { defineTheme } from "vuesho/theme";
import type { TegamiPlugin } from "tegami";
import { changelogPlugin, fetchGitHubReleases, type ChangelogEntry } from "@vuesho/changelog";
import { changelogPages } from "@vuesho/changelog/tegami";
import { ChangelogIndexView, ChangelogPagination, ChangelogTimeline } from "@vuesho/changelog/ui";
import changelogTheme from "@vuesho/changelog/theme";

// These are the types a site reads, from the declarations of the build.

const page = (path: string) => ({ type: "page" as const, path, data: { title: path } });

test("the plugin types the field of the frontmatter and the view", () => {
  const site = createSite({
    docs: { files: [page("index.md")] },
    changelog: { files: [page("v1.md")] },
  }).plugins(changelogPlugin({ source: "changelog", paths: { index: "/releases" } }));
  expectTypeOf<PageOf<typeof site, "changelog">["data"]["packages"]>().toEqualTypeOf<
    Record<string, { version: string }> | undefined
  >();
  expectTypeOf<PageOf<typeof site, "changelog.index">["props"]["entries"]>().toExtend<
    ChangelogEntry[]
  >();
  void (changelogTheme satisfies PluginTheme);
  // The theme of the site replaces the component of the view.
  defineTheme<typeof site>({
    views: {
      "changelog.index": (props: { page: PageOf<typeof site, "changelog.index"> }) =>
        h("p", props.page.props.entries.length),
    },
  });

  const other = createSite({ changelog: { files: [page("v1.md")] } });
  // @ts-expect-error: a source key the site doesn't have
  other.plugins(changelogPlugin({ source: "news" }));
  // @ts-expect-error: only the pages of a site with the plugin have it
  void ({} as PageData).packages;
});

test("the plugin of Tegami and the releases of GitHub", () => {
  expectTypeOf(changelogPages({ dir: "content/changelog" })).toEqualTypeOf<TegamiPlugin>();
  // @ts-expect-error: the folder of the pages is required
  changelogPages({});
  expectTypeOf(fetchGitHubReleases).returns.resolves.toMatchTypeOf<{
    entries: (ChangelogEntry & { prerelease: boolean })[];
    nextPage?: number;
  }>();
});

test("the components take the entries of a changelog", () => {
  const entry: ChangelogEntry = { id: "v1", title: "v1", date: "2026-01-01T00:00:00.000Z" };
  h(ChangelogIndexView, { entries: [entry], pageSize: 20 });
  h(ChangelogTimeline, { entries: [entry] });
  h(ChangelogPagination, { newer: "/changelog", older: "/changelog/3", class: "mt-8" });
  // @ts-expect-error: an entry has a date
  h(ChangelogTimeline, { entries: [{ id: "v1", title: "v1" }] });
});
