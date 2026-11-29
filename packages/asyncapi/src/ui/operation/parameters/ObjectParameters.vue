<script setup lang="ts">
import { computed } from "vue";
import { dereference } from "@vuesho/api-docs/json-schema";
import { AnchorSection } from "@vuesho/api-docs/ui/auto-anchor";
import type { AsyncAPI } from "@vuesho/asyncapi";
import { SchemaUI } from "../../components/schema";
import { SectionHeader } from "../section";

/** The properties of an object schema, as parameters. */
const props = defineProps<{
  id: string;
  title: string;
  schema: AsyncAPI.AsyncAPISchemaObject | undefined;
  headingLevel: number;
}>();
const resolved = computed(() => {
  const value = dereference(props.schema);
  return typeof value === "object" && value?.properties ? value : undefined;
});
</script>

<template>
  <template v-if="resolved">
    <SectionHeader :id="id" :depth="headingLevel" :title="title" />
    <AnchorSection :segments="[id]">
      <div class="rounded-xl border bg-fd-card px-3">
        <SchemaUI
          v-for="(property, name) in resolved.properties"
          :key="name"
          :client="{
            name: String(name),
            required: (resolved.required ?? []).includes(String(name)),
          }"
          :root="property as never"
        />
      </div>
    </AnchorSection>
  </template>
</template>
