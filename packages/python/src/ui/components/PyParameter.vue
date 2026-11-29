<script setup lang="ts">
import type { VNodeChild } from "vue";
import type { Highlighter } from "vuesho/highlight";
import { cn } from "cn";
import { badgeVariants } from "../badge";
import InlineCode from "./InlineCode.vue";

defineProps<{
  highlighter: Pick<Highlighter, "codeToHast">;
  name: string;
  type?: string;
  value?: string;
}>();
defineSlots<{ default?: () => VNodeChild }>();
const badgeClass = cn(badgeVariants({ color: "primary" }));
</script>

<template>
  <div
    data-parameter=""
    class="bg-fd-secondary rounded-lg text-sm p-3 border shadow-md rounded-none first:rounded-t-lg last:rounded-b-lg"
  >
    <div class="flex flex-wrap gap-2 items-center font-mono text-fd-foreground">
      <code :class="badgeClass">param</code>{{ name
      }}<InlineCode
        v-if="type"
        :highlighter="highlighter"
        lang="python"
        class="ms-auto text-fd-muted-foreground not-prose text-xs"
        :code="type"
      />
    </div>
    <div class="text-fd-muted-foreground prose-no-margin mt-4 empty:hidden">
      <InlineCode
        v-if="value"
        :highlighter="highlighter"
        lang="python"
        :code="`= ${value}`"
        class="not-prose text-xs"
      /><slot />
    </div>
  </div>
</template>
