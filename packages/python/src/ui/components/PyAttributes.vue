<script setup lang="ts">
import type { VNodeChild } from "vue";
import { cn } from "cn";
import { cardVariants } from "./variants";

defineSlots<{ default?: () => VNodeChild }>();
const figureClass = cn(cardVariants(), "p-0 divide-y");
</script>

<template>
  <figure :class="figureClass"><slot /></figure>
</template>
