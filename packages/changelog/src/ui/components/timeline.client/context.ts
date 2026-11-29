import { inject, type InjectionKey, type Ref } from "vue";
import type { DateRange } from "../date-range-picker.client";
import type { ChangelogEntryView } from ".";

export interface ChangelogTimelineContext {
  allPackages: Readonly<Ref<string[]>>;
  packages: Readonly<Ref<string[]>>;
  setPackageFilters: (values: string[]) => void;
  range: Readonly<Ref<DateRange>>;
  setRange: (range: DateRange) => void;
  query: Readonly<Ref<string>>;
  setQuery: (query: string) => void;
  filtered: Readonly<Ref<ChangelogEntryView[]>>;
  grouped: Readonly<Ref<[string, ChangelogEntryView[]][]>>;
  hasMore: Readonly<Ref<boolean>>;
  loadMore: () => void;
}

export const ChangelogTimelineKey: InjectionKey<ChangelogTimelineContext> =
  Symbol.for("fd-changelog-timeline");

export function useChangelogTimeline(): ChangelogTimelineContext {
  const ctx = inject(ChangelogTimelineKey, undefined);
  if (!ctx) throw new Error("Must be used within ChangelogTimelineProvider");
  return ctx;
}

export function groupByMonth(entries: ChangelogEntryView[]): [string, ChangelogEntryView[]][] {
  const map = new Map<string, ChangelogEntryView[]>();
  for (const entry of entries) {
    const key = formatMonth(entry.date);
    const list = map.get(key);
    if (list) list.push(entry);
    else map.set(key, [entry]);
  }
  return Array.from(map.entries());
}

function formatMonth(d: Date): string {
  return new Date(d).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDay(d: Date): string {
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
