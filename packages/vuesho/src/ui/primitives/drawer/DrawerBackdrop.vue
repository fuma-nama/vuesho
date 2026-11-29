<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, type HTMLAttributes } from "vue";
import { DrawerCssVars, popupStateAttributes, useDrawerRootContext } from "./context";

/** An overlay beneath the popup. It renders a `<div>` element. */
defineProps</* @vue-ignore */ HTMLAttributes>();
const { open, transitionStatus, swiping, backdropElement } = useDrawerRootContext();
const element = useTemplateRef<HTMLElement>("element");

const stateAttributes = computed(() => ({
  ...popupStateAttributes(open.value, transitionStatus.value),
  "data-swiping": swiping.value ? "" : undefined,
}));
const style = computed(() => ({
  pointerEvents: open.value ? undefined : ("none" as const),
  userSelect: "none" as const,
  WebkitUserSelect: "none" as const,
}));

onMounted(() => {
  const el = element.value;
  if (!el) return;
  // Written outside of the render, because the viewport changes the progress while swiping.
  el.style.setProperty(DrawerCssVars.swipeProgress, "0");
  el.style.setProperty(DrawerCssVars.swipeStrength, "1");
  backdropElement.value = el;
});
onBeforeUnmount(() => {
  if (backdropElement.value === element.value) backdropElement.value = null;
});
</script>

<template>
  <div ref="element" role="presentation" :style="style" v-bind="stateAttributes" />
</template>
