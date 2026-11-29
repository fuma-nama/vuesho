<script setup lang="ts">
import { computed, type VNode } from "vue";
import { getLayoutTabs } from "../shared";
import { LayoutBody } from "./client";
import type { DocsLayoutProps, DocsSlots } from "./index";

const props = withDefaults(defineProps<DocsLayoutProps>(), {
  // Vue casts an absent boolean prop to `false`, so a default of `undefined` keeps it absent.
  tabs: undefined,
});
const slots = defineSlots<DocsSlots>();
// A slot forwarded under a dynamic name is typed with the props of every slot, where `children` is the only prop that
// some slots require.
const names = () => Object.keys(slots) as (keyof DocsSlots)[];
const tabs = computed(() => {
  const { tree, tabs: layoutTabs } = props;

  if (Array.isArray(layoutTabs)) {
    return layoutTabs;
  }
  if (typeof layoutTabs === "object") {
    return getLayoutTabs(tree, layoutTabs);
  }
  if (layoutTabs !== false) {
    return getLayoutTabs(tree);
  }
  return [];
});
const body = computed(() => {
  const { sidebar = {}, tabs: _tabs, ...rest } = props;
  return { ...rest, sidebar };
});
</script>

<template>
  <LayoutBody v-bind="body" :tabs="tabs">
    <template v-for="name in names()" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps as { children: VNode }" />
    </template>
  </LayoutBody>
</template>
