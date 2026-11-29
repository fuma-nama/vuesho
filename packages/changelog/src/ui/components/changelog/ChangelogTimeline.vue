<script setup lang="ts" generic="Entry extends ChangelogEntry">
import { computed, type VNodeChild } from "vue";
import type { ChangelogEntry } from "../../../types";
import ChangelogItem from "./ChangelogItem.vue";

const props = defineProps<{ entries: Entry[] }>();
/** `body` renders the content of an entry, in place of its `content`. */
const slots = defineSlots<{ body?: (props: { entry: Entry }) => VNodeChild }>();
const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const months = computed(() => {
  const out = new Map<string, Entry[]>();
  const sorted = [...props.entries].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );
  for (const entry of sorted) {
    const month = monthFormat.format(new Date(entry.date));
    const items = out.get(month);
    if (items) items.push(entry);
    else out.set(month, [entry]);
  }
  return [...out];
});
</script>

<template>
  <div class="flex flex-col gap-8">
    <section v-for="[month, items] in months" :key="month">
      <h2
        class="sticky top-14 z-1 bg-fd-background/80 py-4 text-sm font-medium text-fd-muted-foreground backdrop-blur-sm"
      >
        {{ month }}
      </h2>
      <ol class="ms-3 border-s ps-6">
        <ChangelogItem v-for="entry in items" :key="entry.id" :entry="entry">
          <template v-if="slots.body" #default>
            <slot name="body" :entry="entry" />
          </template>
        </ChangelogItem>
      </ol>
    </section>
  </div>
</template>
