<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import { useLabel } from "./label";

/**
 * Which way messages go for readers, like `RECEIVE`.
 */
const props = defineProps<
  { action: "send" | "receive"; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
const label = useLabel(() => props.action);
const className = computed(() => cn("shrink-0 text-xs uppercase", props.class));
</script>

<template>
  <Badge :color="action === 'send' ? 'green' : 'blue'" :class="className">{{ label }}</Badge>
</template>
