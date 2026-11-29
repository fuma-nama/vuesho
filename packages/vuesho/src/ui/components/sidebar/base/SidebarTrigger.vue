<script setup lang="ts">
import { computed, type ButtonHTMLAttributes } from "vue";
import { useTranslations } from "../../../translate";
import { useSidebar } from "./context";

defineProps</* @vue-ignore */ ButtonHTMLAttributes>();

const { open, setOpen } = useSidebar();
const t = useTranslations({ note: "sidebar" });
const label = computed(() =>
  open.value
    ? t("Close Sidebar", { note: "aria-label" })
    : t("Open Sidebar", { note: "aria-label" }),
);
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :aria-expanded="open"
    aria-controls="nd-sidebar-mobile"
    @click="setOpen(!open)"
  >
    <slot />
  </button>
</template>
