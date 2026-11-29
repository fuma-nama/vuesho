<script setup lang="ts">
import { computed } from "vue";
import { Plus } from "../../icons";
import { useObject, type FieldKey } from "@vuesho/stf";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { getDefaultValue, type ObjectNode } from "@vuesho/story/type-tree";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";
import FieldRow from "./FieldRow.vue";
import { rowButtonClassName } from "./shared";
import type { FieldEntry } from "./types";

const props = defineProps<{ fieldName: FieldKey; node: ObjectNode }>();
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const t = useTranslations({ note: "story arguments form" });
// Like the attributes of elements, too many properties are shown only when added.
const isLazy = computed(() => props.node.properties.length > 100);
const definitions = computed(() => {
  const out: Record<string, ObjectNode["properties"][number]> = {};
  for (const prop of props.node.properties) out[prop.name] = prop;
  return out;
});
const { properties, onAppend, _objectKeys } = useObject(
  () => props.fieldName,
  () => ({
    lazy: isLazy.value,
    defaultValue: () => getDefaultValue(props.node) as object,
    properties: definitions.value,
  }),
);
const entries = computed(() =>
  properties.value.map(({ field, key, info }): FieldEntry => ({
    fieldName: field,
    name: key,
    node: info.type,
    removal: info.required ? undefined : "unset",
  })),
);
const hiddenKeys = computed(() => {
  if (!isLazy.value) return [];
  const shown = new Set(_objectKeys.value);
  return props.node.properties.filter((prop) => !shown.has(prop.name)).map((prop) => prop.name);
});
const triggerClassName = cn(
  rowButtonClassName,
  "rounded-none border-0 bg-transparent p-0 ps-4 pe-1.75 focus:ring-0",
);
</script>

<template>
  <FieldRow
    v-for="entry in entries"
    :key="entry.name"
    :entry="entry"
    @navigate="emit('navigate', entry, entries)"
  />
  <Select
    v-if="hiddenKeys.length > 0"
    :value="null"
    @update:value="(v) => v !== null && onAppend(v as string)"
  >
    <SelectTrigger :class="triggerClassName">
      <Plus class="size-3.5" />
      <SelectValue :placeholder="t('Show Property')" />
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
</template>
