<script setup lang="ts">
import { computed } from "vue";
import { useTabsGroups } from "../../../../contexts/tree";
import { useSpaciousLayout } from "../..";
import TabsMenu from "./TabsMenu.vue";

const { props: layout } = useSpaciousLayout();
const groups = useTabsGroups(() => layout.value.tabs);
const start = computed(() =>
  Math.max(
    0,
    groups.value.findLastIndex((group) => typeof group.active?.root !== "string"),
  ),
);
const borderClass = "border-t";
</script>

<template>
  <div
    v-if="start < groups.length"
    class="flex flex-col rounded-xl border bg-fd-secondary/50 overflow-clip"
  >
    <template v-for="(group, i) in groups" :key="i">
      <TabsMenu
        v-if="i >= start"
        :options="group.options"
        :class="i > start ? borderClass : undefined"
      />
    </template>
  </div>
</template>
