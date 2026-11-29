<script setup lang="ts">
import type { VNodeChild } from "vue";
import { ChevronRight } from "../icons";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "vuesho/ui/components/ui/collapsible";
import { cn } from "cn";

defineSlots<{ default: () => VNodeChild }>();
const triggerClass = cn(
  buttonVariants({
    variant: "secondary",
    size: "sm",
    className: "group",
  }),
);
</script>

<template>
  <Collapsible class="my-6">
    <CollapsibleTrigger :class="triggerClass">
      Source Code
      <ChevronRight class="size-3.5 text-fd-muted-foreground group-data-[state=open]:rotate-90" />
    </CollapsibleTrigger>
    <CollapsibleContent class="prose-no-margin"><slot /></CollapsibleContent>
  </Collapsible>
</template>
