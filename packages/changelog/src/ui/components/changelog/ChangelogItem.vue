<script setup lang="ts">
import { computed, type VNodeChild } from "vue";
import ChangelogMarkdown from "./ChangelogMarkdown.vue";
import type { ChangelogEntry } from "../../../types";

const props = defineProps<{ entry: ChangelogEntry }>();
/** The rendered content of the entry, which replaces `content`. */
const slots = defineSlots<{ default?: () => VNodeChild }>();
const dayFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const date = computed(() => new Date(props.entry.date));
const versions = computed(() =>
  props.entry.versions?.filter(({ name, version }) => `${name}@${version}` !== props.entry.title),
);
</script>

<template>
  <li :id="entry.id" class="scroll-mt-28 pb-10 last:pb-0">
    <div class="mb-2 flex flex-wrap items-center gap-1.5">
      <time
        :datetime="date.toISOString()"
        class="relative pe-2 text-xs font-medium text-fd-primary tabular-nums"
      >
        <span
          class="absolute -start-6 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fd-primary rtl:translate-x-1/2"
        />
        {{ dayFormat.format(date) }}
      </time>
      <span
        v-for="{ name, version } in versions"
        :key="name"
        class="rounded-md border bg-fd-secondary px-1.5 py-0.5 font-mono text-xs text-fd-secondary-foreground"
      >
        {{ name }}@{{ version }}
      </span>
    </div>
    <h3 class="mb-4 font-semibold">
      <a v-if="entry.url" :href="entry.url" class="hover:text-fd-primary">{{ entry.title }}</a>
      <template v-else>{{ entry.title }}</template>
    </h3>
    <div class="prose prose-sm text-fd-muted-foreground">
      <slot v-if="slots.default" />
      <ChangelogMarkdown v-else-if="entry.content" :content="entry.content" />
    </div>
  </li>
</template>
