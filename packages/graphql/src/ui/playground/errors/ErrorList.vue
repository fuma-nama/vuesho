<script setup lang="ts">
import { computed, type HTMLAttributes, type PropType } from "vue";
import { TriangleAlert } from "../../icons";
import { cn } from "cn";
import type { ResponseError } from "./errors";

const props = defineProps({
  errors: { type: Array as PropType<ResponseError[]>, required: true },
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const className = computed(() =>
  cn("flex flex-col gap-1.5 bg-amber-500/5 px-4 py-2.5 text-xs", props.class),
);
</script>

<template>
  <ul :class="className">
    <li v-for="(error, i) in errors" :key="i" class="flex gap-2">
      <TriangleAlert class="mt-px size-3.5 shrink-0 text-amber-500" />
      <p class="min-w-0 flex-1 wrap-break-word text-amber-700 dark:text-amber-300">
        {{ error.message
        }}<span v-if="error.path" class="ms-2 font-mono break-all text-fd-muted-foreground">{{
          error.path
        }}</span
        ><span v-if="error.location" class="ms-2 font-mono text-fd-muted-foreground tabular-nums">{{
          error.location
        }}</span>
      </p>
    </li>
  </ul>
</template>
