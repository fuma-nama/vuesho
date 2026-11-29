<script setup lang="ts">
import { computed, type PropType } from "vue";
import NotionBlock from "./NotionBlock.vue";
import type { NotionBlock as Block } from "../blocks";

const props = defineProps({ items: { type: Array as PropType<Block[]>, required: true } });
const bulletedClass = "my-3 list-disc space-y-1 ps-6 [li_&]:my-1";
const numberedClass = "my-3 list-decimal space-y-1 ps-6 [li_&]:my-1";
const first = computed(() => props.items[0]!);
const numbered = computed(() =>
  first.value.type === "numbered_list_item" ? first.value.numbered_list_item : undefined,
);
const type = computed(() => {
  const format = numbered.value?.list_format;
  if (format === "letters") return "a";
  if (format === "roman") return "i";
  return undefined;
});
</script>

<template>
  <ol
    v-if="numbered"
    :class="numberedClass"
    data-notion-list="numbered"
    :start="numbered.list_start_index"
    :type="type"
  >
    <NotionBlock v-for="item in items" :key="item.id" :block="item" />
  </ol>
  <ul v-else :class="bulletedClass" data-notion-list="bulleted">
    <NotionBlock v-for="item in items" :key="item.id" :block="item" />
  </ul>
</template>
