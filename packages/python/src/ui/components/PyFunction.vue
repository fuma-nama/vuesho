<script setup lang="ts">
import type { VNodeChild } from "vue";
import type { Highlighter } from "vuesho/highlight";
import { cn } from "cn";
import { badgeVariants } from "../badge";
import InlineCode from "./InlineCode.vue";
import { cardVariants } from "./variants";

defineProps<{
  highlighter: Pick<Highlighter, "codeToHast">;
  name: string;
  type: string;
  kind?: "func" | "constructor";
}>();
defineSlots<{ default?: () => VNodeChild }>();
const figureClass = cn(cardVariants());
const badgeClass = cn(badgeVariants({ color: "func" }));
</script>

<template>
  <figure :class="figureClass">
    <div class="flex gap-2 items-center font-mono flex-wrap mb-4">
      <code :class="badgeClass">{{ kind ?? "func" }}</code>{{ name
      }}<InlineCode
        :highlighter="highlighter"
        lang="python"
        class="not-prose text-xs text-fd-muted-foreground"
        :code="type"
      />
    </div>
    <div class="text-fd-muted-foreground prose-no-margin"><slot /></div>
  </figure>
</template>
