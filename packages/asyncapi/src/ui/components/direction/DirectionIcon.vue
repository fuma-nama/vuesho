<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { ArrowRight, Smartphone } from "../../icons";
import { cn } from "cn";
import { useLabel } from "./label";

/**
 * Which way messages go for readers as an icon: an arrow into the phone when they receive the messages, out of it when
 * they send them. The icons are sized by the font size, over the sizes of icons in hosts like the items of a sidebar.
 */
const props = defineProps<
  { action: "send" | "receive"; class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes
>();
const label = useLabel(() => props.action);
const incoming = computed(() => props.action === "send");
const className = computed(() =>
  cn(
    "inline-flex shrink-0 items-center gap-px",
    incoming.value ? "text-green-600 dark:text-green-400" : "text-blue-600 dark:text-blue-400",
    props.class,
  ),
);
</script>

<template>
  <span role="img" :aria-label="label" :title="label" :class="className">
    <ArrowRight v-if="incoming" class="size-[0.875em]! rtl:rotate-180" />
    <Smartphone class="size-[1em]!" />
    <ArrowRight v-if="!incoming" class="size-[0.875em]! rtl:rotate-180" />
  </span>
</template>
