<script setup lang="ts">
import type { Tone } from "./types";

withDefaults(
  defineProps<{
    label: string;
    size?: "sm" | "md" | "lg";
    count?: number;
    disabled?: boolean;
    tone?: Tone;
    tags?: string[];
    meta?: { id: number; note?: string };
    since?: Date;
    onPick?: (value: string) => void;
  }>(),
  { size: "md" },
);
defineEmits<{ click: [] }>();
</script>

<template>
  <button><slot name="icon" />{{ label }}<slot /></button>
</template>
