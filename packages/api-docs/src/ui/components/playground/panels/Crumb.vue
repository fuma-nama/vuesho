<script setup lang="ts">
import { ChevronRight } from "../../../icons";
</script>

<template>
  <li
    class="flex min-w-0 items-center gap-0.5 last:shrink-0 motion-safe:transition-opacity motion-safe:starting:opacity-0"
  >
    <ChevronRight class="size-3.5 shrink-0 text-fd-muted-foreground/60" />
    <slot />
  </li>
</template>
