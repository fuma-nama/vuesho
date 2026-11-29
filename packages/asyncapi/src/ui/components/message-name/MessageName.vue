<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { cn } from "cn";
import type { OperationMessage } from "@vuesho/asyncapi/client";

/** The name of a message, which is code, a key or a `name`, unless the message has a title. */
const props = defineProps<{ item: OperationMessage; class?: HTMLAttributes["class"] }>();
const className = computed(() => cn(!props.item.message.title && "font-mono", props.class));
</script>

<template>
  <span :class="className">{{ item.name }}</span>
</template>
