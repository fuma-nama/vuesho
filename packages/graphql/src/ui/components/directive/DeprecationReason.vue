<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { Markdown } from "../markdown";

/** The reason of `@deprecated`, in the tone of its label, like the rows of the Schema UI. */
const props = defineProps<{ reason: string; class?: HTMLAttributes["class"] }>();
const className = computed(() =>
  cn("prose-no-margin text-yellow-700 dark:text-yellow-400", props.class),
);
</script>

<template>
  <div :class="className"><Markdown :md="reason" /></div>
</template>
