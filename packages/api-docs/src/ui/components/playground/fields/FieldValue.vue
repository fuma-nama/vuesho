<script setup lang="ts">
import { computed, type PropType } from "vue";
import { Upload } from "../../../icons";
import { useFieldValue, type FieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import CellAutocomplete from "./CellAutocomplete.vue";
import CellSelect from "./CellSelect.vue";
import { getOptions, getSuggestions, literalLabel, type Schema } from "./shared";

const props = defineProps({
  id: { type: String, required: true },
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  field: { type: Object as PropType<Schema>, required: true },
});
const [value, setValue] = useFieldValue(() => props.fieldName);
const t = useTranslations({ note: "playground" });

const suggestions = computed(() => getSuggestions(props.field));
const options = computed(() => getOptions(props.field));
const optionItems = computed(() =>
  options.value?.map((option, i) => ({
    value: String(i),
    // The labels are literal values, as the cell shows them.
    label: literalLabel(option.label),
  })),
);
const optionIndex = computed(() => {
  const idx = options.value?.findIndex((option) => option.value === value.value) ?? -1;
  return idx !== -1 ? String(idx) : null;
});
const fileName = computed(() => (value.value instanceof File ? value.value.name : undefined));
const text = computed(() => (value.value == null ? "" : String(value.value)));
const isNumber = computed(() => props.field.type === "integer" || props.field.type === "number");
const isSecret = computed(() => props.field.format === "password");
const placeholder = computed(() => {
  const hint = props.field.default ?? props.field.examples?.[0];
  // A secret is empty until entered, not an empty string.
  if (value.value === "" && !isSecret.value) return '""';
  if (hint !== undefined && typeof hint !== "object") return String(hint);
  return t("Enter value");
});

function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.item(0);
  if (file) setValue(file);
}
function onInput(event: Event) {
  const input = event.target as HTMLInputElement;
  if (!isNumber.value) setValue(input.value);
  else setValue(Number.isNaN(input.valueAsNumber) ? undefined : input.valueAsNumber);
}
</script>

<template>
  <span v-if="field.type === 'null'" class="flex flex-1 items-center px-3 font-mono text-xs">
    null
  </span>
  <label
    v-else-if="field.type === 'string' && field.format === 'binary'"
    :for="id"
    class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3"
  >
    <Upload class="size-3.5 shrink-0 text-fd-muted-foreground" />
    <span v-if="fileName !== undefined" class="truncate">{{ fileName }}</span>
    <span v-else class="text-fd-muted-foreground">{{ t("Choose a file") }}</span>
    <input :id="id" type="file" class="sr-only" @change="onFile" />
  </label>
  <CellAutocomplete
    v-else-if="suggestions"
    :id="id"
    :items="suggestions"
    :value="text"
    :placeholder="t('Enter value')"
    @update:value="(next) => setValue(next)"
  />
  <CellSelect
    v-else-if="optionItems && optionItems.length > 0"
    :id="id"
    :items="optionItems"
    :value="optionIndex"
    :placeholder="t('Select')"
    @update:value="(next) => setValue(options![Number(next)]!.value)"
  />
  <input
    v-else
    :id="id"
    :type="isNumber ? 'number' : isSecret ? 'password' : 'text'"
    :step="isNumber ? 'any' : undefined"
    autocomplete="off"
    :spellcheck="false"
    :placeholder="placeholder"
    :value="text"
    class="min-w-0 flex-1 bg-transparent px-3 text-fd-foreground outline-hidden placeholder:text-fd-muted-foreground/70"
    @input="onInput"
  />
</template>
