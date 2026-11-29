<script setup lang="ts">
import { AccordionContent, AccordionItem, Accordions } from "../../components/accordion";
import type { OperationMessage } from "@vuesho/asyncapi/client";
import MessageDetail from "./MessageDetail.vue";
import MessageHeader from "./MessageHeader.vue";

/**
 * The messages, linked by `#{id}.{message id}`. A single message starts open.
 */
defineProps<{ id: string; messages: OperationMessage[]; headingLevel: number }>();
</script>

<template>
  <Accordions type="multiple" :default-value="messages.length === 1 ? messages[0]!.id : undefined">
    <AccordionItem
      v-for="item in messages"
      :key="item.id"
      :value="item.id"
      :anchor-segments="[id, item.id]"
    >
      <MessageHeader :item="item" :depth="headingLevel" />
      <AccordionContent>
        <MessageDetail :item="item" />
      </AccordionContent>
    </AccordionItem>
  </Accordions>
</template>
