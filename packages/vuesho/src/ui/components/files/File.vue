<script setup lang="ts">
import { computed } from "vue";
import { FileIcon } from "../../icons";
import { cn } from "cn";
import { itemVariants } from "./context";
import type { FileProps } from "./index";

const props = defineProps<FileProps>();
const className = computed(() => cn(itemVariants({ class: props.class })));
</script>

<template>
  <div :class="className">
    <slot name="icon">
      <template v-if="icon !== undefined">{{ icon }}</template>
      <FileIcon v-else /> </slot
    >{{ name }}
  </div>
</template>
