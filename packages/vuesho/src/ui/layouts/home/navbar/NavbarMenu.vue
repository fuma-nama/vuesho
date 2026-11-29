<script setup lang="ts">
import { computed, type HTMLAttributes, type LiHTMLAttributes } from "vue";
import { NavigationMenuItem } from "reka-ui";
import { cn } from "cn";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ LiHTMLAttributes
>();
const className = computed(() => cn("list-none", props.class));
</script>

<template>
  <NavigationMenuItem :class="className">
    <slot />
  </NavigationMenuItem>
</template>
