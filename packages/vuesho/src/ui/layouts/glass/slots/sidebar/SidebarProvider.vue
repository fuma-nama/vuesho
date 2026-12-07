<script setup lang="ts">
import { nextTick, provide, shallowRef, toRef } from "vue";
import { useHotKey } from "../../../../utils/hotkey";
import { SidebarKey } from "./context";
import type { SidebarProviderProps } from "./index";

const props = withDefaults(defineProps<SidebarProviderProps>(), { collapsible: true });
const collapsed = shallowRef(false);

useHotKey(
  (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key !== "b") return;
    e.preventDefault();
    void collapseWithFocus(!collapsed.value);
  },
  { enabled: () => props.collapsible, ignoreTyping: true },
);

provide(SidebarKey, {
  collapsible: toRef(props, "collapsible"),
  collapsed,
  setCollapsed: (v) => void collapseWithFocus(v),
});

/** Collapses or expands the sidebar. When that hides the focused element, focus moves to the visible sidebar trigger. */
async function collapseWithFocus(value: boolean) {
  const active = document.activeElement;
  collapsed.value = value;
  await nextTick();
  if (active && (!active.isConnected || active.matches("[inert] *"))) {
    document.querySelector<HTMLElement>('[aria-controls="nd-sidebar"]:not([inert] *)')?.focus();
  }
}
</script>

<template>
  <slot />
</template>
