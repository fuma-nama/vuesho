<script setup lang="ts">
import { computed, type PropType } from "vue";
import { stringifyFieldKey, type FieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import FieldCard from "./FieldCard.vue";
import FieldValue from "./FieldValue.vue";
import Row from "./Row.vue";
import { fieldConstraints, type Schema } from "./shared";
import TypePill from "./TypePill.vue";

/**
 * A primitive field. `type`, at the end of its input box, and `start`, fixed text before its input like the scheme of a
 * token, are also slots of the same name. The slot `action` goes in the last column, like unsetting the value, and
 * `end` goes after its input.
 */
const props = defineProps({
  name: { type: String, required: true },
  type: { type: String, default: undefined },
  required: { type: Boolean, default: false },
  /** Shows the required mark. Defaults to `required`. */
  marked: { type: Boolean, default: undefined },
  description: { type: String, default: undefined },
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  field: { type: Object as PropType<Schema>, required: true },
  start: { type: String, default: undefined },
});
const slots = defineSlots<{
  type?: () => unknown;
  start?: () => unknown;
  action?: () => unknown;
  end?: () => unknown;
}>();
const t = useTranslations({ note: "schema UI" });
const id = computed(() => stringifyFieldKey(props.fieldName));
const constraints = computed(() => fieldConstraints(props.field, t));
</script>

<template>
  <Row :name="name" :required="marked ?? required" :html-for="id">
    <template v-if="description || constraints.length > 0" #info>
      <FieldCard
        :name="name"
        :field="field"
        :description="description"
        :constraints="constraints"
      />
    </template>
    <template v-if="type || slots.type || slots.action" #aside>
      <TypePill :type="type">
        <template v-if="slots.type" #type><slot name="type" /></template>
        <template v-if="slots.action" #action><slot name="action" /></template>
      </TypePill>
    </template>
    <label
      v-if="start || slots.start"
      :for="id"
      class="flex shrink-0 items-center ps-3 text-fd-muted-foreground"
    >
      <slot name="start">{{ start }}</slot>
    </label>
    <FieldValue :id="id" :field-name="fieldName" :field="field" />
    <slot name="end" />
  </Row>
</template>
