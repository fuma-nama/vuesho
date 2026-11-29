<script setup lang="ts">
import type { MessageSchema, OperationMessage } from "@vuesho/asyncapi/client";
import type { Part } from "../examples";
import JsonSchemaCard from "./JsonSchemaCard.vue";
import RawSchemaCard from "./RawSchemaCard.vue";

defineProps<{ item: OperationMessage; part: Part; schema: MessageSchema }>();
</script>

<template>
  <RawSchemaCard
    v-if="schema.schemaFormat !== undefined"
    :name="part"
    :schema="schema.schema"
    :schema-format="schema.schemaFormat"
  />
  <JsonSchemaCard v-else :item="item" :part="part" :schema="schema.schema" />
</template>
