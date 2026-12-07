<script setup lang="ts">
import { computed, type ButtonHTMLAttributes } from "vue";
import { SidebarIcon, XIcon } from "../../../../icons";
import * as Base from "vuesho/ui/components/sidebar/base";
import { useTranslations } from "vuesho/ui/translate";

defineProps</* @vue-ignore */ ButtonHTMLAttributes>();

const { open, setOpen } = Base.useSidebar();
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
    aria-controls="nd-sidebar"
    @click="setOpen(!open)"
  >
    <span
      class="grid *:col-start-1 *:row-start-1 *:transition-[translate,opacity] *:duration-200 *:ease-[ease-out] motion-reduce:*:transition-none"
    >
      <SidebarIcon :class="open ? 'translate-y-full opacity-0' : 'delay-200'" />
      <XIcon :class="open ? 'delay-200' : 'translate-y-full opacity-0'" />
    </span>
  </button>
</template>
