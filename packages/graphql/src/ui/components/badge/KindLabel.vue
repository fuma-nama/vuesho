<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import { getKindColor } from "./colors";

/** Shows the kind of an operation or a named type, like `QUERY`, as a badge. */
defineProps<{ kind: string; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <Badge :class="$props.class" :color="getKindColor(kind)">{{ kind.toUpperCase() }}</Badge>
</template>
