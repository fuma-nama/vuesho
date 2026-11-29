<script setup lang="ts">
import { computed, type PropType } from "vue";
import { Trash2, X } from "../../../icons";
import { useDataEngine, useFieldValue } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import { useResolvedSchema, useSchemaContext } from "../schema";
import ActionButton from "./ActionButton.vue";
import NavRow from "./NavRow.vue";
import QuietRow from "./QuietRow.vue";
import SchemaSwitch from "./SchemaSwitch.vue";
import { getType, typeLabel, type Schema } from "./shared";
import TypeSelects from "./TypeSelects.vue";
import type { FieldEntry } from "./types";
import ValueRow from "./ValueRow.vue";

/** A field of an object or array. `type`, a type label in place of the one of the schema, is also a slot. */
const props = defineProps({
  entry: { type: Object as PropType<FieldEntry>, required: true },
  required: { type: Boolean, default: false },
  description: { type: String, default: undefined },
  type: { type: String, default: undefined },
  /** Removes the field, like an item, which is required but not marked. */
  onRemove: { type: Function as PropType<() => void>, default: undefined },
});
const emit = defineEmits<{ navigate: [] }>();
const slots = defineSlots<{ type?: () => unknown }>();
const { readOnly, writeOnly } = useSchemaContext();
const resolved = useResolvedSchema(() => props.entry.schema);
const engine = useDataEngine();
const t = useTranslations({ note: "playground" });
const [isUnset] = useFieldValue(() => props.entry.fieldName, {
  compute: (value) => value === undefined,
});

function hidden(field: Schema) {
  return Boolean((field.readOnly && !readOnly.value) || (field.writeOnly && !writeOnly.value));
}
const quiet = computed(() => !props.required && isUnset.value);
function descriptionOf(field: Schema) {
  return props.description ?? resolved.value.description ?? field.description;
}
function isNested(field: Schema) {
  const type = getType(field);
  // Their unions are selected in their own panels.
  return type === "object" || type === "array";
}
function unset() {
  engine.value.delete(props.entry.fieldName);
}
</script>

<template>
  <template v-if="entry.schema !== false">
    <template v-if="quiet">
      <QuietRow
        v-if="!hidden(resolved)"
        :name="entry.name"
        :field-name="entry.fieldName"
        :field="resolved"
        :description="description ?? resolved.description"
        :type="type"
        @navigate="emit('navigate')"
      >
        <template v-if="slots.type" #type><slot name="type" /></template>
      </QuietRow>
    </template>
    <SchemaSwitch v-else :field-name="entry.fieldName" :schema="entry.schema">
      <template #default="{ field, selectors }">
        <template v-if="!hidden(field)">
          <NavRow
            v-if="isNested(field)"
            :name="entry.name"
            :required="required"
            :marked="required && !onRemove"
            :description="descriptionOf(field)"
            :field-name="entry.fieldName"
            :field="field"
            :type="slots.type ? undefined : (type ?? typeLabel(field, true))"
            @navigate="emit('navigate')"
          >
            <template v-if="slots.type" #type><slot name="type" /></template>
            <template v-if="onRemove || !required" #action>
              <ActionButton
                v-if="onRemove"
                :label="t('Remove Item', { note: 'aria-label' })"
                @click="onRemove()"
              >
                <Trash2 />
              </ActionButton>
              <ActionButton v-else :label="t('Unset')" @click="unset"><X /></ActionButton>
            </template>
          </NavRow>
          <ValueRow
            v-else
            :name="entry.name"
            :required="required"
            :marked="required && !onRemove"
            :description="descriptionOf(field)"
            :field-name="entry.fieldName"
            :field="field"
            :type="selectors.length > 0 || slots.type ? undefined : (type ?? typeLabel(field))"
          >
            <template v-if="selectors.length > 0" #type>
              <TypeSelects :selectors="selectors" />
            </template>
            <template v-else-if="slots.type" #type><slot name="type" /></template>
            <template v-if="onRemove || !required" #action>
              <ActionButton
                v-if="onRemove"
                :label="t('Remove Item', { note: 'aria-label' })"
                @click="onRemove()"
              >
                <Trash2 />
              </ActionButton>
              <ActionButton v-else :label="t('Unset')" @click="unset"><X /></ActionButton>
            </template>
          </ValueRow>
        </template>
      </template>
    </SchemaSwitch>
  </template>
</template>
