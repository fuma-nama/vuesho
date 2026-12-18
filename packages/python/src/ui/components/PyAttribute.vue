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
const badgeClass = cn(badgeVariants({ color: "attribute" }));
</script>

<template>
  <div class="p-3">
    <div class="flex gap-2 items-center flex-wrap font-mono">
      <code :class="badgeClass">attribute</code>{{ name
      }}<InlineCode
        v-if="type"
        :highlighter="highlighter"
        lang="python"
        class="not-prose text-fd-muted-foreground text-xs"
        :code="type"
      />
    </div>
    <div class="text-fd-muted-foreground prose-no-margin mt-2 empty:hidden">
      <InlineCode
        v-if="value"
        :highlighter="highlighter"
        lang="python"
        class="not-prose text-xs"
        :code="`= ${value}`"
      /><slot />
    </div>
  </div>
</template>
