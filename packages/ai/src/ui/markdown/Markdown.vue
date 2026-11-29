<script setup lang="ts">
import { computed } from "vue";
import remend from "remend";
import Block from "./Block.vue";
import { splitBlocks } from "./parse";

/**
 * An answer in Markdown. While `live`, only its last block re-renders, with unclosed syntax completed.
 */
const props = defineProps<{ text: string; live: boolean }>();
const blocks = computed(() => splitBlocks(props.text));
</script>

<template>
  <div class="prose prose-sm prose-no-margin">
    <Block
      v-for="(block, i) in blocks"
      :key="i"
      :text="live && i === blocks.length - 1 ? remend(block, { linkMode: 'text-only' }) : block"
      :live="live && i === blocks.length - 1"
    />
  </div>
</template>
