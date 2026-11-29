<script setup lang="ts">
import { computed, provide, shallowRef } from "vue";
import { SelectRoot as Root } from "reka-ui";
import { SelectKey, type SelectItemData } from "./context";

// Like `<Select.Root />` of Base UI, it takes `items`, whose labels `SelectValue` shows, on the server too.
const props = withDefaults(
  defineProps<{
    items?: readonly SelectItemData[];
    value?: unknown;
    defaultValue?: unknown;
    disabled?: boolean;
  }>(),
  { disabled: false },
);
const emit = defineEmits<{ "update:value": [value: unknown] }>();

const state = shallowRef<unknown>(props.defaultValue ?? null);
const value = computed(() => (props.value === undefined ? state.value : props.value));
function setValue(next: unknown) {
  if (props.value === undefined) state.value = next;
  emit("update:value", next);
}

provide(SelectKey, { items: computed(() => props.items), value });
</script>

<template>
  <Root
    :model-value="value as never"
    :disabled="disabled"
    @update:model-value="(next: unknown) => setValue(next)"
  >
    <slot />
  </Root>
</template>
