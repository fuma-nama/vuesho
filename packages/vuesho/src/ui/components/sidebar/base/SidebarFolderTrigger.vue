<script setup lang="ts">
import { computed, type ButtonHTMLAttributes } from "vue";
import { ChevronDown } from "../../../icons";
import { cn } from "cn";
import { CollapsibleTrigger } from "../../ui/collapsible";
import { useFolder } from "./context";

defineProps</* @vue-ignore */ ButtonHTMLAttributes>();

const { open, collapsible } = useFolder()!;
const iconClass = computed(() =>
  cn("ms-auto transition-transform", !open.value && "-rotate-90 rtl:rotate-90"),
);
</script>

<template>
  <CollapsibleTrigger v-if="collapsible">
    <slot />
    <ChevronDown data-icon :class="iconClass" />
  </CollapsibleTrigger>
  <div v-else><slot /></div>
</template>
