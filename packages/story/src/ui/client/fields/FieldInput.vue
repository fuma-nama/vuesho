<script setup lang="ts">
import { computed, h, type Component } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { typeToString, type TypeNode } from "@vuesho/story/type-tree";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";
import { formatDate, inputClassName, isFixed } from "./shared";

/** The input of a primitive value. */
const props = defineProps<{ id: string; node: TypeNode; value: unknown; required: boolean }>();
const emit = defineEmits<{ change: [value: unknown] }>();
const t = useTranslations({ note: "story arguments form" });
// The placeholder of an empty string, which tells it from an unset value.
const EMPTY_TEXT = '""';

const unsetLabel: Component = () =>
  h("span", { class: "font-sans text-fd-muted-foreground" }, t("Unset"));
const enumItems = computed(() => {
  const { node } = props;
  if (node.type !== "enum") return [];
  const items: { value: number; label: string | Component }[] = node.members.map((member, i) => ({
    value: i,
    label: member.label,
  }));
  if (!props.required) items.push({ value: -1, label: unsetLabel });
  return items;
});
const enumValue = computed(() => {
  const { node } = props;
  if (node.type !== "enum") return null;
  const idx = node.members.findIndex((member) => member.value === props.value);
  return idx !== -1 ? idx : props.required ? null : -1;
});
const dateClassName = computed(() =>
  cn(inputClassName, !(props.value instanceof Date) && "text-fd-muted-foreground/70"),
);

function onEnumChange(i: unknown) {
  const { node } = props;
  if (i === null || node.type !== "enum") return;
  emit("change", i === -1 ? undefined : node.members[i as number]!.value);
}

function onDateInput(event: Event) {
  const { value } = event.target as HTMLInputElement;
  // A date at local midnight, like `new Date(year, month, day)`.
  emit("change", value ? new Date(`${value}T00:00`) : undefined);
}

function onInput(event: Event) {
  const input = event.target as HTMLInputElement;
  if (props.node.type === "number") {
    emit("change", Number.isNaN(input.valueAsNumber) ? undefined : input.valueAsNumber);
  } else if (props.node.type !== "bigint") {
    emit("change", input.value);
  } else if (input.value.length === 0) {
    emit("change", undefined);
  } else {
    try {
      emit("change", BigInt(input.value));
    } catch {
      // not an integer
    }
  }
}
</script>

<template>
  <span
    v-if="isFixed(node)"
    class="flex flex-1 items-center px-3 font-mono text-fd-muted-foreground"
  >
    {{ typeToString(node) }}
  </span>
  <Select
    v-else-if="node.type === 'enum'"
    :items="enumItems"
    :value="enumValue"
    @update:value="onEnumChange"
  >
    <SelectTrigger
      :id="id"
      class="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent py-0 ps-3 pe-1 font-mono text-[0.8125rem] hover:bg-transparent focus:ring-0 focus-visible:outline-hidden"
    >
      <SelectValue class="truncate" :placeholder="t('Select')" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="item in enumItems"
        :key="item.value"
        :value="item.value"
        class="font-mono text-[0.8125rem]"
      >
        <template v-if="typeof item.label === 'string'">{{ item.label }}</template>
        <component :is="item.label" v-else />
      </SelectItem>
    </SelectContent>
  </Select>
  <div v-else-if="node.type === 'boolean'" class="flex flex-1 items-center gap-0.5 px-2">
    <button
      v-for="option in [true, false]"
      :key="String(option)"
      type="button"
      :aria-pressed="value === option"
      class="h-6 rounded px-2 font-mono text-xs text-fd-muted-foreground transition-colors hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring aria-pressed:bg-fd-background aria-pressed:text-fd-foreground aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-fd-border dark:aria-pressed:bg-fd-accent"
      @click="emit('change', option)"
    >
      {{ String(option) }}
    </button>
  </div>
  <input
    v-else-if="node.type === 'date'"
    :id="id"
    type="date"
    :value="value instanceof Date ? formatDate(value) : ''"
    :class="dateClassName"
    @input="onDateInput"
  />
  <input
    v-else
    :id="id"
    :type="node.type === 'number' || node.type === 'bigint' ? 'number' : 'text'"
    :step="node.type === 'number' ? 'any' : undefined"
    autocomplete="off"
    :spellcheck="false"
    :placeholder="value === '' ? EMPTY_TEXT : t('Enter value')"
    :value="value == null ? '' : String(value)"
    :class="inputClassName"
    @input="onInput"
  />
</template>
