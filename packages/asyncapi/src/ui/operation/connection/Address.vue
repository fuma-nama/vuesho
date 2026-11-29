<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";

/** A channel address, with its parameters highlighted. */
const props = defineProps<{ value: string; class?: HTMLAttributes["class"] }>();
const className = computed(() =>
  cn("flex shrink-0 items-center whitespace-pre text-fd-foreground", props.class),
);
const parts = computed(() => props.value.split(/(\{[^}]*\}|\/)/));
</script>

<template>
  <span :class="className">
    <template v-for="(part, i) in parts" :key="i">
      <template v-if="i % 2 === 0">{{ part }}</template>
      <span v-else-if="part === '/'" class="text-fd-muted-foreground">/</span>
      <span v-else class="rounded-md bg-fd-primary/10 px-1 text-fd-primary">{{ part }}</span>
    </template>
  </span>
</template>
