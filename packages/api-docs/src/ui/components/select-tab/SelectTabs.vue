<script setup lang="ts">
import { provide, shallowRef } from "vue";
import { SelectTabsKey } from "./context";

const props = defineProps<{ defaultValue?: string }>();
const value = shallowRef<string | null>(props.defaultValue ?? null);
provide(SelectTabsKey, {
  value,
  setValue: (next) => {
    value.value = next;
  },
});
</script>

<template>
  <slot />
</template>
