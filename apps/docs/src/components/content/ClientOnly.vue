<script setup lang="ts">
// Renders its default slot in the browser only, once the app is mounted, and its `fallback` slot until then, like the
// time zone of the reader. The Markdown of a page is never rendered in a browser, so it holds the default slot.
import { onMounted, shallowRef } from "vue";
import type { MarkdownContext } from "vuesho/client";

defineOptions({
  markdown: async ({ slots }: MarkdownContext) => (await slots.default?.()) ?? "",
});

const mounted = shallowRef(false);

onMounted(() => {
  mounted.value = true;
});
</script>

<template>
  <slot v-if="mounted" />
  <slot v-else name="fallback" />
</template>
