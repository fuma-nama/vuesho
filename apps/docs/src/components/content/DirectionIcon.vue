<script setup lang="ts">
// The icon that `@vuesho/asyncapi` shows beside an operation in the sidebar, drawn as `DirectionIcon` of its UI draws it.
import { ArrowRight, Smartphone } from "@lucide/vue";

const props = defineProps<{ action: "send" | "receive" }>();
const incoming = props.action === "send";
const label = incoming ? "Receive" : "Send";
</script>

<template>
  <span
    role="img"
    :aria-label="label"
    :title="label"
    :class="[
      'inline-flex shrink-0 items-center gap-px',
      incoming ? 'text-green-600 dark:text-green-400' : 'text-blue-600 dark:text-blue-400',
    ]"
  >
    <ArrowRight v-if="incoming" class="size-[0.875em] rtl:rotate-180" />
    <Smartphone class="size-[1em]" />
    <ArrowRight v-if="!incoming" class="size-[0.875em] rtl:rotate-180" />
  </span>
</template>
