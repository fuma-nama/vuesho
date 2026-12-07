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
const isStreamingBlock = (i: number) => props.live && i === blocks.value.length - 1;
</script>

<template>
  <div class="prose prose-sm prose-no-margin">
    <Block
      v-for="(block, i) in blocks"
      :key="i"
      :text="isStreamingBlock(i) ? remend(block, { linkMode: 'text-only' }) : block"
      :live="isStreamingBlock(i)"
    />
  </div>
</template>
