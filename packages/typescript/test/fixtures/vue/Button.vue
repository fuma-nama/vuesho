<script setup lang="ts">
import type { Size } from "./types";

/** A button. */
export interface ButtonProps {
  /**
   * The size of the button.
   */
  size?: Size;
  /** @deprecated use `inert` */
  disabled?: boolean;
  /** @internal */
  secret?: string;
  label: string;
}

withDefaults(defineProps<ButtonProps>(), { size: "md" });
defineEmits<{ click: [event: MouseEvent] }>();
</script>

<template>
  <button>{{ label }}</button>
</template>
