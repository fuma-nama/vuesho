<script setup lang="ts">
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
