<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { dereference } from "@vuesho/api-docs/json-schema";
import type { OperationMessage } from "@vuesho/asyncapi/client";
import { MessageBindings } from "../../bindings";
import { Markdown } from "../../components/markdown";
import { MessageExamples } from "../examples";
import { ExternalDocs } from "../section";
import MessageSchemaCard from "./MessageSchemaCard.vue";

const props = defineProps<{ item: OperationMessage }>();
const t = useTranslations({ note: "operation page" });
const correlationId = computed(() => dereference(props.item.message.correlationId));
// The details are aligned with the name of the message, after the chevron.
// A wide page puts the example beside the schemas, their tops aligned.
</script>

<template>
  <div class="flex flex-col gap-3 ps-5.5 pb-4 text-sm">
    <div v-if="item.message.description" class="prose-no-margin">
      <Markdown :md="item.message.description" />
    </div>
    <div class="flex flex-col gap-x-6 gap-y-3 @4xl:flex-row @4xl:items-start">
      <div class="flex min-w-0 flex-1 flex-col gap-3">
        <MessageSchemaCard v-if="item.payload" :item="item" part="payload" :schema="item.payload" />
        <MessageSchemaCard v-if="item.headers" :item="item" part="headers" :schema="item.headers" />
        <div
          v-if="correlationId"
          class="not-prose flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[0.8125rem]"
        >
          <span class="text-fd-muted-foreground">{{ t("Correlation ID") }}</span>
          <code>{{ correlationId.location }}</code>
          <div
            v-if="correlationId.description"
            class="basis-full text-fd-muted-foreground prose-no-margin"
          >
            <Markdown :md="correlationId.description" />
          </div>
        </div>
        <MessageBindings :bindings="item.message.bindings" />
        <ExternalDocs :docs="item.message.externalDocs" />
      </div>
      <MessageExamples :item="item" />
    </div>
  </div>
</template>
