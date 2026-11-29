<script setup lang="ts">
import { computed, h, type Component, type FunctionalComponent, type PropType } from "vue";
import { Cookie, Route, Rows3, SlidersHorizontal } from "../../../icons";
import { useTranslations } from "vuesho/ui/translate";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { anyFields } from "@vuesho/api-docs/ui/components/playground/schema";
import {
  FieldRow,
  getRemoval,
  type FieldEntry,
} from "@vuesho/api-docs/ui/components/playground/fields";
import { Section } from "@vuesho/api-docs/ui/components/playground/panels";
import type { ParameterObject } from "@vuesho/openapi";
import { useOperation, type OperationParameters } from "@vuesho/openapi/client";
import type {
  PlaygroundAuth,
  PlaygroundClientOptions,
  RequestBodyInfo,
} from "@vuesho/openapi/playground";
import AuthSection from "./AuthSection.vue";
import BodySection from "./BodySection.vue";
import type { AuthTarget } from "./context";

const props = defineProps({
  auth: { type: Object as PropType<PlaygroundAuth>, required: true },
  body: { type: Object as PropType<RequestBodyInfo>, default: undefined },
  sectionNames: { type: Object as PropType<Record<string, string>>, required: true },
  renderParameterField: {
    type: Function as PropType<PlaygroundClientOptions["renderParameterField"]>,
    default: undefined,
  },
  renderBodyField: {
    type: Function as PropType<PlaygroundClientOptions["renderBodyField"]>,
    default: undefined,
  },
});
const emit = defineEmits<{
  navigate: [entry: FieldEntry, siblings: FieldEntry[]];
  authorize: [target: AuthTarget];
}>();
const t = useTranslations({ note: "playground" });
const info = useOperation();

const sectionIcons: Record<OperationParameters["in"], Component> = {
  path: Route,
  query: SlidersHorizontal,
  header: Rows3,
  cookie: Cookie,
};

const isEmpty = computed(
  () =>
    props.auth.requirements.value.length === 0 && info.value.parameters.length === 0 && !props.body,
);
const groups = computed(() =>
  info.value.parameters.map(({ in: type, items }) => ({
    type,
    items,
    entries: items.map((param): FieldEntry => ({
      fieldName: [type, param.name],
      name: param.name,
      schema: getParameterSchema(param),
      removal: getRemoval(param.required ?? false, false),
    })),
  })),
);

function getParameterSchema(param: ParameterObject): JsonSchema {
  if (param.content) {
    for (const type in param.content)
      return (param.content[type].schema ?? anyFields) as JsonSchema;
  }

  return (param.schema ?? anyFields) as JsonSchema;
}

/** The input of a parameter, from `renderParameterField` or the default one. */
const ParameterField: FunctionalComponent<{
  entries: FieldEntry[];
  index: number;
  param: ParameterObject;
}> = ({ entries, index, param }) => {
  const renderDefault = (schema?: JsonSchema) => {
    const entry = schema === undefined ? entries[index] : { ...entries[index], schema };
    // The override is kept when switching between siblings in the navigated panel.
    const siblings =
      schema === undefined ? entries : entries.map((item, i) => (i === index ? entry : item));

    return h(FieldRow, {
      entry,
      required: param.required,
      description: param.description,
      onNavigate: () => emit("navigate", entry, siblings),
    });
  };
  const custom = props.renderParameterField?.(entries[index].fieldName, param, { renderDefault });

  return custom === undefined ? renderDefault() : custom;
};
ParameterField.props = ["entries", "index", "param"];
</script>

<template>
  <p
    v-if="isEmpty"
    class="flex h-full items-center justify-center p-6 text-center text-sm text-fd-muted-foreground"
  >
    {{ t("This endpoint has no parameters.") }}
  </p>
  <template v-else>
    <AuthSection
      v-if="auth.requirements.value.length > 0"
      :auth="auth"
      @authorize="(target) => emit('authorize', target)"
    />
    <Section
      v-for="{ type, items, entries } in groups"
      :key="type"
      :icon="sectionIcons[type]"
      :title="sectionNames[type]"
      :count="items.length"
    >
      <template v-for="(param, i) in items" :key="param.name">
        <ParameterField :entries="entries" :index="i" :param="param" />
      </template>
    </Section>
    <BodySection
      v-if="body"
      :body="body"
      :render-body-field="renderBodyField"
      @navigate="(entry, siblings) => emit('navigate', entry, siblings)"
    />
  </template>
</template>
