<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { CircleCheck, CircleX, Info, TriangleAlert } from "./icons";
import { cn } from "cn";

const iconClass = "size-5 -me-0.5 fill-(--callout-color) text-fd-card";

const props = withDefaults(
  defineProps<
    {
      /** @defaultValue info */
      type?: "info" | "warn" | "error" | "success" | "warning";
      class?: string;
    } & /* @vue-ignore */ HTMLAttributes
  >(),
  { type: "info", class: undefined },
);

const resolved = computed(() => {
  if (props.type === "warn") return "warning";
  if ((props.type as unknown) === "tip") return "info";
  return props.type;
});
const className = computed(() =>
  cn(
    "flex gap-2 my-4 rounded-xl border bg-fd-card p-3 ps-1 text-sm text-fd-card-foreground shadow-md",
    props.class,
  ),
);
const style = computed(() => ({
  "--callout-color": `var(--color-fd-${resolved.value}, var(--color-fd-muted))`,
}));
</script>

<template>
  <div :class="className" :style="style">
    <div role="none" class="w-0.5 bg-(--callout-color)/50 rounded-sm" />
    <Info v-if="resolved === 'info'" :class="iconClass" />
    <TriangleAlert v-else-if="resolved === 'warning'" :class="iconClass" />
    <CircleX v-else-if="resolved === 'error'" :class="iconClass" />
    <CircleCheck v-else-if="resolved === 'success'" :class="iconClass" />
    <div class="flex flex-col gap-2 min-w-0 flex-1"><slot /></div>
  </div>
</template>
