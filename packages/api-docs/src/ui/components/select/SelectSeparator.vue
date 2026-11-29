<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { SelectSeparator as Primitive } from "reka-ui";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const className = computed(() => cn("my-1 h-px bg-fd-muted", props.class));
</script>

<template>
  <Primitive :class="className" />
</template>
