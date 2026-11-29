<script setup lang="ts">
import { computed, type PropType } from "vue";
import { ChevronDown, Plus } from "../../../icons";
import { cn } from "cn";
import { useObject, type FieldKey } from "@vuesho/stf";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { useTranslations } from "vuesho/ui/translate";
import { SelectIcon, SelectTrigger } from "reka-ui";
import { Select, SelectContent, SelectItem, SelectValue } from "../../select";
import { useSchemaUtils } from "../schema";
import FieldRow from "./FieldRow.vue";
import NewPropertyRow from "./NewPropertyRow.vue";
import { getRemoval } from "./resolve";
import { rowButtonClassName, type Schema } from "./shared";
import type { FieldEntry } from "./types";

const props = defineProps({
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  field: { type: Object as PropType<Schema>, required: true },
});
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "playground" });
const { generateDefault } = useSchemaUtils();
const schemaKeys = computed(() =>
  props.field.properties ? Object.keys(props.field.properties) : [],
);
const options = computed(() => {
  const field = props.field as Schema & {
    /** Renders the fields only when added. Defaults to `true` for objects with over 100 properties. */
    "x-playground-lazy"?: boolean;
  };
  const {
    patternProperties = {},
    additionalProperties,
    "x-playground-lazy": isLazy = schemaKeys.value.length > 100,
  } = field;
  return {
    isLazy,
    isDynamic: Object.keys(patternProperties).length > 0 || Boolean(additionalProperties),
    patternProperties,
    additionalProperties,
  };
});
const { properties, onAppend, onDelete, _objectKeys } = useObject<JsonSchema>(
  () => props.fieldName,
  () => ({
    lazy: options.value.isLazy,
    defaultValue: () => generateDefault(props.field) as object,
    properties: props.field.properties ?? {},
    fallback: options.value.additionalProperties,
    patternProperties: options.value.patternProperties,
  }),
);
const hiddenKeys = computed(() =>
  options.value.isLazy ? schemaKeys.value.filter((key) => !_objectKeys.value.includes(key)) : [],
);
const entries = computed(() =>
  properties.value.map((child): FieldEntry => ({
    fieldName: child.field,
    name: child.key,
    schema: child.info,
    removal: getRemoval(props.field.required?.includes(child.key) ?? false, child.kind !== "fixed"),
  })),
);
const triggerClassName = computed(() =>
  cn(rowButtonClassName, "cursor-pointer", options.value.isDynamic && "border-b"),
);
</script>

<template>
  <FieldRow
    v-for="(child, i) in properties"
    :key="child.key"
    :entry="entries[i]!"
    :required="field.required?.includes(child.key) ?? false"
    :on-remove="child.kind === 'fixed' ? undefined : () => onDelete(child.key)"
    @navigate="emit('navigate', entries[i]!, entries)"
  />
  <Select
    v-if="hiddenKeys.length > 0"
    :value="null"
    @update:value="(next) => next !== null && onAppend(next as string)"
  >
    <SelectTrigger :class="triggerClassName">
      <Plus class="size-3.5 shrink-0" />
      <span class="flex min-w-0 items-center gap-1.5">
        <SelectValue class="truncate" :placeholder="t('Show Property')" />
        <SelectIcon class="shrink-0">
          <ChevronDown class="size-3.5" />
        </SelectIcon>
      </span>
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="key in hiddenKeys"
        :key="key"
        :value="key"
        class="font-mono text-[0.8125rem]"
      >
        {{ key }}
      </SelectItem>
    </SelectContent>
  </Select>
  <NewPropertyRow v-if="options.isDynamic" @append="(name) => onAppend(name)" />
</template>
