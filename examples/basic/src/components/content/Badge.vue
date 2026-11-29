<script setup lang="ts">
import type { MarkdownContext } from "vuesho/client";

defineProps<{ text: string }>();

defineOptions({
  markdown: ({ props }: MarkdownContext<{ text: string }>) => `**${props.text}**`,
});
</script>

<template>
  <span class="rounded-full border px-2 py-0.5 text-xs font-medium text-fd-primary">{{
    text
  }}</span>
</template>
