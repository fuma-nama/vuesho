<script setup lang="ts">
import { computed, useId } from "vue";
import { Trash2, X } from "../../icons";
import { useDataEngine, useFieldValue, type FieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import { typeToString, type TypeNode } from "@vuesho/story/type-tree";
import type { TypeSelector } from "./field-type";
import FieldInput from "./FieldInput.vue";
import Row from "./Row.vue";
import { isFixed, slotClassName, typeClassName } from "./shared";
import SlotButton from "./SlotButton.vue";
import TypeSelect from "./TypeSelect.vue";
import type { FieldEntry } from "./types";

/** A field with an input, or the value that tells its type. */
const props = defineProps<{
  name: string;
  fieldName: FieldKey;
  node: TypeNode;
  removal?: FieldEntry["removal"];
  /** The select of the members of a union, in place of the type. */
  selector?: TypeSelector;
}>();
const emit = defineEmits<{ remove: [] }>();
const t = useTranslations({ note: "story arguments form" });
const engine = useDataEngine();
const id = useId();
const [value, setValue] = useFieldValue(() => props.fieldName);
const fixed = computed(() => isFixed(props.node));
// An item of an array can't be unset, but isn't marked as required.
const required = computed(() => !props.removal);
const typeText = computed(() =>
  fixed.value || props.node.type === "enum" ? null : typeToString(props.node),
);
</script>

<template>
  <Row :name="name" :required="required" :html-for="id" :read-only="fixed">
    <FieldInput
      :id="id"
      :node="node"
      :value="value"
      :required="removal !== 'unset'"
      @change="setValue"
    />
    <span v-if="selector || typeText" :class="typeClassName">
      <TypeSelect
        v-if="selector"
        :value="selector.value"
        :options="selector.options"
        @change="selector.onChange"
      />
      <template v-else>{{ typeText }}</template>
    </span>
    <span :class="slotClassName">
      <SlotButton
        v-if="removal === 'remove'"
        :label="t('Remove Item', { note: 'aria-label' })"
        @click="emit('remove')"
      >
        <Trash2 />
      </SlotButton>
      <SlotButton
        v-else-if="removal === 'unset' && value !== undefined"
        :label="t('Unset')"
        @click="engine.delete(fieldName)"
      >
        <X />
      </SlotButton>
    </span>
  </Row>
</template>
