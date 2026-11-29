<script setup lang="ts">
import { ChevronRight } from "../../../icons";
import { cn } from "cn";
import { rowButtonClassName } from "./shared";

/** A row that opens something else, like a panel. */
defineProps<{ name: string }>();
const emit = defineEmits<{ click: [] }>();
const className = cn(rowButtonClassName, "group/nav border-b last:border-b-0");
</script>

<template>
  <button type="button" :class="className" @click="emit('click')">
    <span class="flex min-w-0 flex-1 items-center gap-1.5 text-start">
      <span class="truncate"><slot /></span>
      <ChevronRight
        class="size-3.5 shrink-0 text-fd-muted-foreground transition-transform duration-200 group-hover/nav:translate-x-0.5 motion-reduce:transition-none"
      />
    </span>
    <span class="shrink-0 font-mono text-xs text-fd-muted-foreground">{{ name }}</span>
  </button>
</template>
