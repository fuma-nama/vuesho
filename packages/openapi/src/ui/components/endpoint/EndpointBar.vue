<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { MethodLabel } from "../method-label";
import Route from "./Route.vue";

const props = withDefaults(
  defineProps<
    {
      method: string;
      route: string;
      deprecated?: boolean;
      class?: HTMLAttributes["class"];
    } & /* @vue-ignore */ HTMLAttributes
  >(),
  { deprecated: false },
);
const className = computed(() =>
  cn(
    "not-prose flex min-h-11 items-center gap-3 rounded-xl border bg-fd-card p-1.5 ps-3.5 text-sm text-fd-card-foreground",
    props.class,
  ),
);
const routeClass = computed(() => cn("flex-1", props.deprecated && "line-through"));
</script>

<template>
  <div :class="className">
    <MethodLabel :method="method" class="text-xs" />
    <Route :route="route" :class="routeClass" />
    <slot />
  </div>
</template>
