<script setup lang="ts">
import { computed, nextTick, type ButtonHTMLAttributes } from "vue";
import { useTranslations } from "../../../translate";
import { useSidebar } from "./context";

defineProps</* @vue-ignore */ ButtonHTMLAttributes>();

const { collapsed, setCollapsed } = useSidebar();
const t = useTranslations({ note: "sidebar" });
const label = computed(() => t("Collapse Sidebar", { note: "aria-label" }));

async function onClick(e: MouseEvent) {
  const button = e.currentTarget as HTMLElement;
  setCollapsed(!collapsed.value);
  await nextTick();
  if (button.matches("[inert] *")) {
    document.querySelector<HTMLElement>('[aria-controls="nd-sidebar"]:not([inert] *)')?.focus();
  }
}
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    aria-controls="nd-sidebar"
    :aria-expanded="!collapsed"
    :data-collapsed="collapsed"
    @click="onClick"
  >
    <slot />
  </button>
</template>
