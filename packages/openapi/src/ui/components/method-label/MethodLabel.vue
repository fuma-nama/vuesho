<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import { methodColors } from "./colors";

/** Shows the method of an operation, like `GET`, as a badge. */
defineProps<
  { method: string; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
</script>

<template>
  <Badge :class="$props.class" :color="methodColors[method.toUpperCase()] ?? 'gray'">
    {{ method.toUpperCase() }}
  </Badge>
</template>
