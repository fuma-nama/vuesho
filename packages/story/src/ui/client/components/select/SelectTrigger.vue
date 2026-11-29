<script setup lang="ts">
import { computed, type ButtonHTMLAttributes, type HTMLAttributes } from "vue";
import { ChevronDown } from "../../../icons";
import { cn } from "cn";
import { SelectIcon, SelectTrigger as Trigger } from "reka-ui";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ ButtonHTMLAttributes
>();
const className = computed(() =>
  cn(
    "flex items-center w-full rounded-md border p-2 gap-2 text-start text-sm text-fd-secondary-foreground bg-fd-secondary hover:bg-fd-accent focus:outline-hidden focus:ring focus:ring-fd-ring disabled:cursor-not-allowed disabled:opacity-50 data-placeholder:text-fd-muted-foreground",
    props.class,
  ),
);
</script>

<template>
  <Trigger :class="className">
    <slot />
    <SelectIcon class="ms-auto text-fd-muted-foreground shrink-0">
      <ChevronDown class="size-3.5" />
    </SelectIcon>
  </Trigger>
</template>
