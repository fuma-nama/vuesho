<script setup lang="ts">
import type { VNodeChild } from "vue";
import type { Highlighter } from "vuesho/highlight";
import InlineCode from "./InlineCode.vue";

defineProps<{ highlighter: Pick<Highlighter, "codeToHast">; type?: string }>();
defineSlots<{ default?: () => VNodeChild }>();
</script>

<template>
  <div class="border bg-fd-secondary rounded-lg p-3 mt-2">
    <div class="flex flex-wrap gap-2 not-prose">
      <p class="font-medium me-auto">Returns</p>
      <InlineCode :highlighter="highlighter" lang="python" :code="type ?? 'None'" class="text-xs" />
    </div>
    <slot />
  </div>
</template>
