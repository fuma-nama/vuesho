<script setup lang="ts">
import { PackageIcon, SearchIcon, XIcon } from "../../icons";
import { computed } from "vue";
import { cn } from "cn";
import { DateRangePicker } from "../date-range-picker.client";
import { useChangelogTimeline } from "./context";

const { allPackages, packages, setPackageFilters, range, setRange, query, setQuery } =
  useChangelogTimeline();
const hasFilters = computed(
  () => packages.value.length > 0 || Boolean(range.value.from) || query.value.length > 0,
);
const packageClass = (name: string) =>
  cn(
    "rounded-lg border px-2.5 py-1 text-sm transition-colors font-mono text-xs",
    packages.value.includes(name)
      ? "border-fd-primary bg-fd-primary text-fd-primary-foreground"
      : "border-fd-border bg-fd-secondary text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground",
  );

function toggle(name: string) {
  setPackageFilters(
    packages.value.includes(name)
      ? packages.value.filter((p) => p !== name)
      : [...packages.value, name],
  );
}

function clear() {
  setPackageFilters([]);
  setRange({});
  setQuery("");
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="allPackages.length > 0" class="flex flex-wrap items-center gap-2">
      <PackageIcon class="size-3.5 text-fd-primary" />
      <button
        v-for="name in allPackages"
        :key="name"
        type="button"
        :class="packageClass(name)"
        @click="toggle(name)"
      >
        {{ name }}
      </button>
    </div>

    <div class="flex flex-col gap-2 sm:flex-row">
      <DateRangePicker :value="range" @change="setRange" />

      <div class="relative flex-1">
        <SearchIcon
          class="absolute start-2 top-1/2 -translate-y-1/2 size-3.5 text-fd-muted-foreground sm:start-3"
        />
        <input
          :value="query"
          placeholder="Search releases…"
          class="size-full rounded-lg border border-fd-border bg-fd-secondary ps-7 pe-3 py-1.5 text-sm text-fd-secondary-foreground outline-none placeholder:text-fd-muted-foreground focus:border-fd-primary sm:ps-8"
          @input="setQuery(($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>
    <button
      v-if="hasFilters"
      type="button"
      class="inline-flex w-fit text-start items-center gap-2 p-2 -m-2 transition-colors text-fd-muted-foreground outline-none text-xs hover:text-fd-accent-foreground"
      @click="clear"
    >
      <XIcon class="size-3" />
      Clear Filters
    </button>
  </div>
</template>
