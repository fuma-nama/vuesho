<script lang="ts">
// Kept across navigations inside the frame.
let args: Record<string, unknown> | null = null;
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, type Component } from "vue";
import { splitArgs } from "../../utils/args";

/**
 * Renders the component with the arguments from the story panel that embeds this page.
 */
defineProps<{ Component: Component }>();
const value = shallowRef<Record<string, unknown> | null>(null);
const parts = computed(() => (value.value ? splitArgs(value.value) : undefined));
let unsubscribe: (() => void) | undefined;

onMounted(() => {
  value.value = args;
  const onMessage = (e: MessageEvent) => {
    if (
      e.source !== window.parent ||
      e.origin !== location.origin ||
      e.data?.type !== "fumadocs-story:args"
    )
      return;

    args = e.data.args;
    value.value = args;
  };

  window.addEventListener("message", onMessage);
  window.parent.postMessage({ type: "fumadocs-story:ready" }, location.origin);
  unsubscribe = () => window.removeEventListener("message", onMessage);
});
onBeforeUnmount(() => unsubscribe?.());
</script>

<template>
  <component :is="Component" v-if="parts" v-bind="parts.props">
    <template v-for="(content, name) in parts.slots" :key="name" #[name]>{{ content }}</template>
  </component>
</template>
