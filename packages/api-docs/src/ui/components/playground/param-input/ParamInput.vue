<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import { useFieldValue, type FieldKey } from "@vuesho/stf";
import { cn } from "cn";
import { useResolvedSchema } from "../schema";

/** A parameter of a URL edited in place, like `{id}` of `/users/{id}`. */
const props = defineProps({
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  name: { type: String, required: true },
  schema: { type: [Object, Boolean] as PropType<JsonSchema>, default: true },
  description: { type: String, default: undefined },
});
const className =
  "mx-px rounded-md bg-fd-primary/10 px-1.5 py-0.5 text-fd-primary outline-hidden transition-colors placeholder:text-fd-primary/50 hover:bg-fd-primary/15 focus-visible:bg-fd-primary/15 focus-visible:ring-2 focus-visible:ring-fd-primary/30";
const selectClassName = cn(className, "cursor-pointer appearance-none");
const resolved = useResolvedSchema(() => props.schema);
const [value, setValue] = useFieldValue(() => props.fieldName);
const text = computed(() => (value.value == null ? "" : String(value.value)));
const options = computed(() =>
  resolved.value.enum && resolved.value.enum.length > 0 ? resolved.value.enum : undefined,
);
// The selected option is marked on the option, so the server renders it too.
const selected = computed(() => options.value?.indexOf(value.value) ?? -1);
const isNumber = computed(
  () => resolved.value.type === "integer" || resolved.value.type === "number",
);

function onSelect(event: Event) {
  setValue(options.value![Number((event.target as HTMLSelectElement).value)]);
}

function onInput(event: Event) {
  const v = (event.target as HTMLInputElement).value;
  const number = Number(v);
  if (v.length === 0) setValue(undefined);
  // A number of the schema's type that reads back as typed, like `1` but not `1.` or ` `.
  else if (
    isNumber.value &&
    String(number) === v &&
    (resolved.value.type === "integer" ? Number.isInteger(number) : Number.isFinite(number))
  )
    setValue(number);
  else setValue(v);
}
</script>

<template>
  <select
    v-if="options"
    :aria-label="name"
    :title="description"
    :class="selectClassName"
    @change="onSelect"
  >
    <option
      value="-1"
      disabled
      :selected="selected === -1"
      class="bg-fd-popover text-fd-popover-foreground"
    >
      {{ name }}
    </option>
    <option
      v-for="(item, i) in options"
      :key="i"
      :value="i"
      :selected="selected === i"
      class="bg-fd-popover text-fd-popover-foreground"
    >
      {{ String(item) }}
    </option>
  </select>
  <input
    v-else
    :aria-label="name"
    :title="description"
    :value="text"
    :placeholder="name"
    autocomplete="off"
    spellcheck="false"
    :inputmode="isNumber ? 'decimal' : undefined"
    :style="{ width: `calc(${Math.max(text.length, name.length, 1)}ch + 0.75rem)` }"
    :class="className"
    @input="onInput"
  />
</template>
