<script setup lang="ts">
import { computed } from "vue";
import { useAnchorId } from "@vuesho/api-docs/ui/auto-anchor";
import { AccordionHeader, AccordionTrigger } from "../../components/accordion";
import type { OperationMessage } from "@vuesho/asyncapi/client";
import { MessageName } from "../../components/message-name";

/** The title of a message, with its name at the end and its summary below. */
const props = defineProps<{ item: OperationMessage; depth: number }>();
const tag = computed(() => `h${Math.min(props.depth, 6)}`);
const id = useAnchorId(() => []);
// The chevron is centered on the first line.
</script>

<template>
  <AccordionHeader :id="id" :as="tag" class="scroll-m-28 text-sm">
    <AccordionTrigger class="min-w-0 items-start gap-2 py-3 [&>svg]:mt-[3px]">
      <span class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="flex items-baseline gap-2">
          <MessageName :item="item" class="flex-1" />
          <code
            v-if="item.message.title && item.message.name"
            class="max-w-1/2 text-end text-xs font-normal wrap-anywhere text-fd-muted-foreground"
            >{{ item.message.name }}</code
          >
        </span>
        <span v-if="item.message.summary" class="font-normal text-fd-muted-foreground">{{
          item.message.summary
        }}</span>
      </span>
    </AccordionTrigger>
  </AccordionHeader>
</template>
