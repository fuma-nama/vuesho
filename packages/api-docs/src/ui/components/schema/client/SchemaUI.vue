<script setup lang="ts">
import type { PropType } from "vue";
import { SchemaUIProvider, type SchemaUIGeneratedData } from "@vuesho/api-docs/json-schema";
import RootProperty from "./RootProperty.vue";
import SchemaCard from "./SchemaCard.vue";

/** `selector` and `actions` are also slots of the same name, for content other than text. */
defineProps({
  /** The anchor ID of the root schema, which links to a property are resolved against. */
  rootId: { type: String, required: true },
  name: { type: String, required: true },
  required: { type: Boolean, default: false },
  as: { type: String as PropType<"property" | "body">, default: "property" },
  /** Selects the variant of the root schema, like its media type, above the breadcrumbs. */
  selector: { type: String, default: undefined },
  /** The actions of the root schema, like copying its type definitions. */
  actions: { type: String, default: undefined },
  generated: { type: Object as PropType<SchemaUIGeneratedData>, required: true },
});
defineSlots<{ selector?: () => unknown; actions?: () => unknown }>();
</script>

<template>
  <SchemaUIProvider :id="rootId" :name="name" :generated="generated">
    <SchemaCard
      v-if="as === 'body' && generated.refs[generated.$root]!.type !== 'primitive'"
      :id="rootId"
    >
      <template v-if="selector || $slots.selector" #selector>
        <slot name="selector">{{ selector }}</slot>
      </template>
      <template v-if="actions || $slots.actions" #actions>
        <slot name="actions">{{ actions }}</slot>
      </template>
    </SchemaCard>
    <RootProperty v-else :id="rootId" :name="name" :type="generated.$root" :required="required">
      <template #actions>
        <slot name="selector">{{ selector }}</slot>
        <slot name="actions">{{ actions }}</slot>
      </template>
    </RootProperty>
  </SchemaUIProvider>
</template>
