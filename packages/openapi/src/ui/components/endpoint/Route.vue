<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";

const props = defineProps<
  { route: string; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
const className = computed(() =>
  cn(
    "flex min-w-0 items-center overflow-x-auto font-mono text-[0.8125rem] text-nowrap [scrollbar-width:none]",
    props.class,
  ),
);
// The route splits around its variables, runtime expressions like `{$request.body#/url}` included, and its slashes.
const parts = computed(() => props.route.split(/(\{[^}]*\}|\/)/));
</script>

<template>
  <div :class="className">
    <template v-for="(part, index) in parts" :key="index">
      <template v-if="index % 2 === 0">{{ part }}</template>
      <span v-else-if="part === '/'" class="text-fd-muted-foreground">/</span>
      <span v-else class="rounded-md bg-fd-primary/10 px-1 text-fd-primary">{{ part }}</span>
    </template>
  </div>
</template>
