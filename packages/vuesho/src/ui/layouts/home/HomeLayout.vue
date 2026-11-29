<script setup lang="ts">
import { computed, provide } from "vue";
import { useLinkItems } from "../shared";
import { useSlotParts } from "../shared/client";
import { LayoutKey, useBaseSlots } from "./context";
import type { HomeLayoutProps, HomeParts, HomeSlots } from "./index";
import InlineHeader from "./InlineHeader.vue";
import { Container } from "./slots/container";

defineOptions({ inheritAttrs: false });

const props = defineProps<HomeLayoutProps>();
const slots = defineSlots<HomeSlots>();
const part = useSlotParts(slots);
const { baseSlots, baseProps } = useBaseSlots(() => props, part);
const linkItems = useLinkItems(() => props);
const navEnabled = computed(() => props.nav?.enabled ?? true);
const layoutSlots = computed<HomeParts>(() => ({
  ...baseSlots.value,
  header: part("header", InlineHeader),
  container: part("container", Container),
}));

provide(LayoutKey, {
  props: baseProps,
  slots: layoutSlots,
  navItems: computed(() => linkItems.value.navItems),
  menuItems: computed(() => linkItems.value.menuItems),
});
</script>

<template>
  <component :is="layoutSlots.container" v-bind="$attrs">
    <component :is="layoutSlots.header" v-if="navEnabled" />
    <slot />
  </component>
</template>
