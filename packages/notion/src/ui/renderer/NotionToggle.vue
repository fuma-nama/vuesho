<script setup lang="ts">
import type { VNodeChild } from "vue";
import { ChevronRight } from "../icons";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../components/collapsible";

defineProps({ triggerClass: { type: String, required: true } });
defineSlots<{ trigger(): VNodeChild; default(): VNodeChild }>();
const chevronClass =
  "size-3.5 shrink-0 text-fd-muted-foreground transition-transform group-data-[state=open]:rotate-90";
</script>

<template>
  <Collapsible>
    <CollapsibleTrigger :class="triggerClass">
      <ChevronRight :class="chevronClass" />
      <slot name="trigger" />
    </CollapsibleTrigger>
    <CollapsibleContent>
      <div class="ps-5.5"><slot /></div>
    </CollapsibleContent>
  </Collapsible>
</template>
