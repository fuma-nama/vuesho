<script setup lang="ts">
import { computed, type PropType } from "vue";
import NotionBlock from "./NotionBlock.vue";
import NotionList from "./NotionList.vue";
import type { NotionBlock as Block } from "../blocks";

const props = defineProps({ blocks: { type: Array as PropType<Block[]>, required: true } });

// Notion returns list items as siblings, so consecutive items of one type are collected into one list.
const groups = computed(() => {
  const out: { id: string; items?: Block[]; block: Block }[] = [];
  for (const block of props.blocks) {
    const last = out.at(-1);
    const isItem = block.type === "bulleted_list_item" || block.type === "numbered_list_item";
    if (isItem && last?.items && last.block.type === block.type) last.items.push(block);
    else out.push({ id: block.id, block, items: isItem ? [block] : undefined });
  }
  return out;
});
</script>

<template>
  <template v-for="group in groups" :key="group.id">
    <NotionList v-if="group.items" :items="group.items" />
    <NotionBlock v-else :block="group.block" />
  </template>
</template>
