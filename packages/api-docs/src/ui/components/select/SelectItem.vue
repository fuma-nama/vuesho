<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { Check } from "../../icons";
import { cn } from "cn";
import { SelectItem as Primitive, SelectItemIndicator, SelectItemText } from "reka-ui";

const props = withDefaults(
  defineProps<
    {
      value: string | number;
      disabled?: boolean;
      class?: HTMLAttributes["class"];
      /**
       * Shown under the text, outside of what the trigger aligns with. The slot `description` takes other content.
       */
      description?: string;
    } & /* @vue-ignore */ HTMLAttributes
  >(),
  { disabled: false },
);
defineSlots<{ default?: () => unknown; description?: () => unknown }>();
const className = computed(() =>
  cn(
    "flex select-none flex-row items-center gap-2 rounded-md py-1.5 px-2 text-sm outline-hidden data-[highlighted]:bg-fd-accent data-[highlighted]:text-fd-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
    props.class,
  ),
);
</script>

<template>
  <Primitive :value="value" :disabled="disabled" :class="className">
    <div v-if="description || $slots.description" class="flex flex-col">
      <SelectItemText><slot /></SelectItemText>
      <slot name="description">{{ description }}</slot>
    </div>
    <SelectItemText v-else><slot /></SelectItemText>
    <SelectItemIndicator class="ms-auto shrink-0">
      <Check class="size-3.5 text-fd-primary" />
    </SelectItemIndicator>
  </Primitive>
</template>
