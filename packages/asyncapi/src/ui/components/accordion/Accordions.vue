<script setup lang="ts">
import { provide, shallowRef, type HTMLAttributes } from "vue";
import { AccordionRoot as Root } from "reka-ui";
import { AccordionsKey } from "./context";

// `collapsible`, since an open item of Base UI can always be closed. The value of a single accordion is its open item.
const props = withDefaults(
  defineProps<
    {
      type?: "single" | "multiple";
      defaultValue?: string | string[];
      disabled?: boolean;
    } & /* @vue-ignore */ HTMLAttributes
  >(),
  { type: "single", disabled: false },
);

const value = shallowRef<string[]>(
  Array.isArray(props.defaultValue)
    ? props.defaultValue
    : props.defaultValue
      ? [props.defaultValue]
      : [],
);
function setValue(next: string | string[] | undefined) {
  value.value = next === undefined ? [] : Array.isArray(next) ? next : [next];
}

provide(AccordionsKey, {
  open(item) {
    if (props.type === "single") value.value = [item];
    else if (!value.value.includes(item)) value.value = [...value.value, item];
  },
});
</script>

<template>
  <Root
    collapsible
    :type="type"
    :disabled="disabled"
    :model-value="type === 'single' ? value[0] : value"
    @update:model-value="setValue"
  >
    <slot />
  </Root>
</template>
