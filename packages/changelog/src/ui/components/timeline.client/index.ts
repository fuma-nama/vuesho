import type { Component } from "vue";

export { default as ChangelogTimelineProvider } from "./ChangelogTimelineProvider.vue";
export { default as ChangelogFilterPanel } from "./ChangelogFilterPanel.vue";
export { default as ChangelogContent } from "./ChangelogContent.vue";

/** An entry of the timeline. */
export interface ChangelogEntryView {
  url: string;
  title: string;
  description?: string;
  date: Date;
  /** The released packages, by name. */
  packages: { name: string; version: string }[];
  /** The rendered content of the entry. */
  body?: Component;
}
