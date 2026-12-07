import { defineComponent, h } from "vue";
import { baseTheme } from "vuesho/theme";
import type { createContentApp, TestSite } from "@vuesho/testing/app";
import type { ChangelogEntry } from "../../src";
import theme from "../../src/theme";
import { ChangelogPagination, ChangelogTimeline } from "../../src/ui";

export const entry: Parameters<typeof createContentApp>[0] = {
  plugin: "changelog",
  module: "@vuesho/changelog/theme",
  theme: theme as never,
};

export const releases: ChangelogEntry[] = [
  {
    id: "vuesho@1.1.0",
    title: "vuesho@1.1.0",
    date: "2026-11-02T10:00:00.000Z",
    versions: [{ name: "vuesho", version: "1.1.0" }],
    url: "https://github.com/acme/repo/releases/tag/vuesho@1.1.0",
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

export const releasesSite: TestSite = {
  theme: {
    extends: baseTheme,
    layouts: {
      default: defineComponent({
        props: { page: { type: Object, required: true } },
        setup: () => () =>
          h("main", [
            h(ChangelogTimeline, { entries: releases }),
            h(ChangelogPagination, { newer: "/changelog", older: "/changelog/3" }),
          ]),
      }),
    },
  },
};
