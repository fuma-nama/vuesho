<script setup lang="ts">
import { computed, shallowRef, watch, type HTMLAttributes } from "vue";
import * as Base from "../../../../../components/toc";
import { cn } from "cn";
import { RenderNode } from "../../../../shared";

/** Rolls in from the direction of scrolling. The slot `fallback` shows when no heading is active. */
const props = defineProps<{ class?: HTMLAttributes["class"]; activeClassName?: string }>();

const items = Base.useTOCItems();
const infos = Base.useItems();
const active = computed(() => infos.value.find((item) => item.active)?.original);
const roll = shallowRef(1);

watch(active, (active, shown) => {
  roll.value = items.value.indexOf(active!) >= items.value.indexOf(shown!) ? 1 : -1;
});

const className = computed(() =>
  cn("flex min-w-0 overflow-hidden", active.value && props.activeClassName, props.class),
);
</script>

<template>
  <span :class="className">
    <span
      :key="active?.url"
      class="truncate motion-safe:animate-fd-roll-in"
      :style="{ '--fd-roll': roll }"
    >
      <RenderNode v-if="active" :node="active.title" />
      <slot v-else name="fallback" />
    </span>
  </span>
</template>
