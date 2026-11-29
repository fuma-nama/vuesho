<script setup lang="ts">
import { computed, type ButtonHTMLAttributes, type HTMLAttributes } from "vue";
import { NavigationMenuTrigger } from "reka-ui";
import { cn } from "cn";
import { navItemVariants } from "../slots/header";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ ButtonHTMLAttributes
>();
const className = computed(() => cn(navItemVariants(), "text-sm rounded-md", props.class));
</script>

<template>
  <NavigationMenuTrigger :class="className">
    <slot />
  </NavigationMenuTrigger>
</template>
