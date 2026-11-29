<script setup lang="ts">
import { computed, nextTick, type PropType } from "vue";
import { Plus } from "../../../icons";
import { cn } from "cn";
import { stringifyFieldKey, useDataEngine, type FieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import { useFieldInfo, useSchemaUtils } from "../schema";
import ActionButton from "./ActionButton.vue";
import FieldCard from "./FieldCard.vue";
import { resolveField } from "./resolve";
import Row from "./Row.vue";
import {
  fieldConstraints,
  getMember,
  getOptions,
  getType,
  typeLabel,
  valueLabel,
  type Schema,
} from "./shared";
import TypePill from "./TypePill.vue";

/**
 * An optional field out of the request. Clicking it adds the field and moves to its input. `type` is also a slot.
 */
const props = defineProps({
  name: { type: String, required: true },
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  field: { type: Object as PropType<Schema>, required: true },
  description: { type: String, default: undefined },
  type: { type: String, default: undefined },
});
const emit = defineEmits<{ navigate: [] }>();
const engine = useDataEngine();
const { generateDefault } = useSchemaUtils();
const { info } = useFieldInfo(props.fieldName, () => props.field);
const t = useTranslations({ note: "playground" });
const tSchema = useTranslations({ note: "schema UI" });
const id = computed(() => stringifyFieldKey(props.fieldName));
const label = computed(() => t("Add {name}", { variables: { name: props.name } }));
const constraints = computed(() => fieldConstraints(props.field, tSchema));
const hint = computed(() => {
  const example = props.field.const ?? props.field.default ?? props.field.examples?.[0];
  // Objects show their preview once added.
  return example !== null && typeof example === "object" ? undefined : example;
});
const hintClassName = computed(() =>
  cn(
    "truncate",
    (typeof hint.value !== "string" || getOptions(props.field)) && "font-mono text-xs",
  ),
);

// The type chosen before stays, and the value matches it.
function member() {
  return getMember(props.field, info.value) ?? props.field;
}
function add() {
  engine.value.update(props.fieldName, generateDefault(member()));
}

async function edit() {
  const target = member();
  add();
  await nextTick();
  const kind = getType(resolveField(target, engine.value.get(props.fieldName)) ?? props.field);
  if (kind === "object" || kind === "array") return emit("navigate");

  const editor = document.getElementById(id.value);
  editor?.focus();
  if (editor instanceof HTMLInputElement) editor.select();
  else editor?.click();
}
</script>

<template>
  <Row :name="name" :html-for="id" quiet>
    <template v-if="description || constraints.length > 0" #info>
      <FieldCard
        :name="name"
        :field="field"
        :description="description"
        :constraints="constraints"
      />
    </template>
    <template #aside>
      <TypePill quiet :type="$slots.type ? undefined : (type ?? typeLabel(field, true))">
        <template v-if="$slots.type" #type><slot name="type" /></template>
        <template #action>
          <ActionButton :label="label" :tab-index="-1" @click="add"><Plus /></ActionButton>
        </template>
      </TypePill>
    </template>
    <button
      :id="id"
      type="button"
      :aria-label="label"
      class="flex min-w-0 flex-1 items-center px-3 text-start text-fd-muted-foreground/70 outline-hidden"
      @click="edit"
    >
      <span v-if="hint !== undefined" :class="hintClassName">{{ valueLabel(hint) }}</span>
    </button>
  </Row>
</template>
