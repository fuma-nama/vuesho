<script setup lang="ts">
import { computed, type HTMLAttributes, type SVGAttributes } from "vue";
import { Loader2Icon } from "../../icons";
import { cn } from "cn";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ SVGAttributes>();
const className = computed(() => cn("size-4 animate-spin", props.class));
</script>

<template>
  <Loader2Icon role="status" aria-label="Loading" :class="className" />
</template>
