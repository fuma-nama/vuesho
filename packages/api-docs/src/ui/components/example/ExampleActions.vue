<script setup lang="ts">
import type { Component, HTMLAttributes } from "vue";
import { cn } from "cn";

/**
 * The actions of the title bar of a code block, with the controls of the default slot before its copy button. Give it
 * the props of the slot `actions` of the code block.
 */
const props = defineProps<{ class?: HTMLAttributes["class"]; children?: Component }>();
const className = () => cn("flex items-center", props.class);
</script>

<template>
  <div :class="className()">
    <slot />
    <component :is="children" v-if="children" />
  </div>
</template>
