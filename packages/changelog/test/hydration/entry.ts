import { defineComponent, h } from "vue";
import { baseTheme } from "vuesho/theme";
import type { createContentApp, TestSite } from "@vuesho/testing/app";
import type { ChangelogEntry } from "../../src";
import theme from "../../src/theme";
import { ChangelogPagination, ChangelogTimeline } from "../../src/ui";

/**
 * The theme of `changelogPlugin()` as a site receives it. Its types are those of the built `vuesho/client`, while the
 * entry is the type of the test app.
 */
export const entry: Parameters<typeof createContentApp>[0] = {
  plugin: "changelog",
  module: "@vuesho/changelog/theme",
  theme: theme as never,
};

/** Releases of GitHub, as `fetchGitHubReleases()` gives them, with their notes in Markdown. */
export const releases: ChangelogEntry[] = [
  {
    id: "vuesho@1.1.0",
    title: "vuesho@1.1.0",
    date: "2026-11-02T10:00:00.000Z",
    versions: [{ name: "vuesho", version: "1.1.0" }],
    url: "https://github.com/acme/repo/releases/tag/vuesho@1.1.0",
    // An image of the notes, on a host that no image optimizer of a site lists.
    content: "Notes of 1.1.0\n\n![Screenshot](https://user-images.example.com/screenshot.png)",
  },
  {
    id: "v1",
    title: "The first release",
    date: "2026-10-20T10:00:00.000Z",
    versions: [{ name: "vuesho", version: "1.0.0" }],
    content: "Notes of 1.0.0",
  },
];

/** A page of a site that shows releases with the timeline of Fumadocs, and links to the other pages. */
export const releasesSite: TestSite = {
  theme: {
    extends: baseTheme,
    layouts: {
      default: defineComponent({
        props: { page: { type: Object, required: true } },
        setup: () => () =>
          h("main", [
            // Without the slot `body`, the timeline renders the content of each entry.
            h(ChangelogTimeline, { entries: releases }),
            h(ChangelogPagination, { newer: "/changelog", older: "/changelog/3" }),
          ]),
      }),
    },
  },
};
