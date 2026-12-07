<script setup lang="ts">
import { computed, onMounted, provide, shallowRef, toRef } from "vue";
import { useHotKey } from "../../utils/hotkey";
import { DEFAULT_HOT_KEYS, SearchKey } from "./context";
import type { SearchProviderProps } from "./index";

const props = withDefaults(defineProps<SearchProviderProps>(), {
  hotKey: () => DEFAULT_HOT_KEYS,
});
const isOpen = shallowRef<boolean>();
onMounted(() => {
  const whenIdle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 200));
  whenIdle(() => {
    isOpen.value ??= false;
  });
});
const setIsOpen = (value: boolean) => {
  isOpen.value = value;
};

useHotKey((e) => {
  if (props.hotKey.every((v) => (typeof v.key === "string" ? e.key === v.key : v.key(e)))) {
    isOpen.value = !isOpen.value;
    e.preventDefault();
  }
});

provide(SearchKey, {
  enabled: true,
  open: computed(() => isOpen.value ?? false),
  hotKey: toRef(props, "hotKey"),
  setOpenSearch: setIsOpen,
});
</script>

<template>
  <component
    :is="SearchDialog"
    v-if="SearchDialog && isOpen !== undefined"
    :open="isOpen"
    :links="links"
    v-bind="options"
    @update:open="setIsOpen"
  />

  <slot />
</template>
