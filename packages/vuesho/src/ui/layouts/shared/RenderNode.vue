<script setup lang="ts">
import { computed, isVNode, type Component } from "vue";
import { VueshoError } from "vuesho/internal";

/**
 * Renders a node in data, like `text` or `icon` of a link item, or a name of the page tree. A node is a text or a
 * component, like `() => h("span", …)`.
 */
defineOptions({ inheritAttrs: false });
const props = defineProps<{ node?: string | number | Component }>();

// A part renders its data each time it mounts, while Vue renders a VNode in one place only, so a VNode given as data
// would show nothing after its first mount. Vue's `Component` type admits a VNode, so it is refused here. A number
// renders as text.
const node = computed(() => {
  if (isVNode(props.node)) {
    throw new VueshoError(
      "A VNode is given as a node of layout data, like the text of a link or a name of the page tree, which renders each time its part mounts, while a VNode renders in one place only: give a component instead, like `() => h(...)`.",
    );
  }
  return props.node;
});
</script>

<template>
  <template v-if="typeof node === 'string' || typeof node === 'number'">{{ node }}</template>
  <component :is="node" v-else-if="node" v-bind="$attrs" />
</template>
