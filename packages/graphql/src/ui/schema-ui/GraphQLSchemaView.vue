<script setup lang="ts">
import { computed, h, type PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { SchemaUI, type SchemaUIProps } from "@vuesho/api-docs/ui/components/schema";
import {
  generateGraphQLSchemaUI,
  useGraphQL,
  type GenerateGraphQLSchemaUIOptions,
  type SchemaViewRoot,
} from "@vuesho/graphql/client";
import { Directives } from "../components/directive";
import { Markdown } from "../components/markdown";
import EnumValues from "./EnumValues.vue";

/** The Schema UI of a type, an argument or a field of the schema. */
const props = defineProps({
  client: { type: Object as PropType<Omit<SchemaUIProps, "generated">>, required: true },
  /** A field-like root, or a schema coordinate like `Query.orders`. */
  root: { type: [Object, String] as PropType<SchemaViewRoot | string>, required: true },
});
const graphql = useGraphQL();
const t = useTranslations();
const renderers: Omit<GenerateGraphQLSchemaUIOptions, "translations"> = {
  renderMarkdown: (md) => h(Markdown, { md }),
  // The chips join the other tags.
  renderDirectives: (directives) => h(Directives, { directives, class: "contents" }),
  renderEnumValues: (type) => h(EnumValues, { type }),
};
const generated = computed(() =>
  generateGraphQLSchemaUI(graphql.value.schema, props.root, {
    translations: t.translations,
    ...renderers,
  }),
);
</script>

<template>
  <SchemaUI v-bind="client" :generated="generated" />
</template>
