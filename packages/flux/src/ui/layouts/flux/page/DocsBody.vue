<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";

/** Adds typography styles to the content. */
const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() => cn("prose flex-1", props.class));
</script>

<template>
  <div :class="className">
    <slot />
  </div>
</template>
