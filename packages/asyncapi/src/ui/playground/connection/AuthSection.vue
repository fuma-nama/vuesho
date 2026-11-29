<script lang="ts">
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import type { FieldEntry } from "@vuesho/api-docs/ui/components/playground/fields";
import type { SecurityRequirement } from "@vuesho/asyncapi/client";
import type { PlaygroundTransport } from "@vuesho/asyncapi/playground";

const stringSchema: JsonSchema = { type: "string" };
const secretSchema: JsonSchema = { type: "string", format: "password" };
const credentialsSchema: JsonSchema = {
  type: "object",
  properties: { username: stringSchema, password: secretSchema },
};

/** The input of a scheme, `undefined` when the transport can't apply it. */
function getAuthEntry(
  { id, scheme }: SecurityRequirement,
  transport: PlaygroundTransport | undefined,
): FieldEntry | undefined {
  // An API key in the query is a part of the URL.
  if (scheme.type === "httpApiKey" && scheme.in === "query" && scheme.name)
    return { fieldName: ["query", scheme.name], name: scheme.name, schema: secretSchema };
  if (!transport?.auth?.(scheme)) return;
  const credentials =
    scheme.type === "userPassword" ||
    (scheme.type === "http" && scheme.scheme?.toLowerCase() === "basic");

  return {
    fieldName: ["auth", id],
    name: scheme.name ?? "token",
    schema: credentials ? credentialsSchema : secretSchema,
  };
}
</script>

<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { Info, KeyRound } from "../../icons";
import { T } from "vuesho/ui/translate";
import { useDataEngine } from "@vuesho/stf";
import { FieldRow, FieldRows } from "@vuesho/api-docs/ui/components/playground/fields";
import { Section } from "@vuesho/api-docs/ui/components/playground/panels";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vuesho/api-docs/ui/components/select";

/** One of the alternative schemes, which readers pick to enter. */
const props = defineProps<{
  title: string;
  items: SecurityRequirement[];
  transport?: PlaygroundTransport;
}>();
const emit = defineEmits<{ navigate: [entry: FieldEntry, siblings: FieldEntry[]] }>();
const engine = useDataEngine();
const selected = shallowRef(
  Math.max(
    0,
    props.items.findIndex((item) => getAuthEntry(item, props.transport)),
  ),
);
// The selected server can change to one with fewer schemes.
const index = computed(() => (selected.value < props.items.length ? selected.value : 0));
const item = computed(() => props.items[index.value]!);
const entry = computed(() => getAuthEntry(item.value, props.transport));
const options = computed(() =>
  props.items.map((item, i) => ({ value: String(i), label: item.id })),
);

function select(value: unknown) {
  if (value === null) return;
  // The value of the previous scheme isn't sent anymore.
  if (entry.value) engine.value.delete(entry.value.fieldName);
  selected.value = Number(value);
}
</script>

<template>
  <Section :icon="KeyRound" :title="title">
    <template #actions>
      <Select
        v-if="options.length > 1"
        :items="options"
        :value="String(index)"
        @update:value="select"
      >
        <SelectTrigger
          :aria-label="title"
          class="h-7 w-auto max-w-60 gap-1.5 border-0 bg-transparent px-2 font-mono text-xs hover:bg-fd-accent focus:ring-0 focus-visible:ring-2 -me-3"
        >
          <SelectValue class="truncate" />
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem
            v-for="option in options"
            :key="option.value"
            :value="option.value"
            class="font-mono text-xs"
            >{{ option.label }}</SelectItem
          >
        </SelectContent>
      </Select>
      <code v-else class="truncate text-xs text-fd-muted-foreground">{{ options[0]!.label }}</code>
    </template>
    <div
      v-if="!entry"
      class="flex gap-2 border-b px-4 py-2.5 text-xs text-fd-muted-foreground last:border-b-0"
    >
      <Info class="mt-px size-3.5 shrink-0" />
      <p class="min-w-0 flex-1">
        <T text="The playground can't send {scheme}." note="playground">
          <template #scheme>
            <code>{{ item.id }}</code>
          </template>
        </T>
      </p>
    </div>
    <FieldRows
      v-else-if="entry.schema === credentialsSchema"
      :entry="entry"
      @navigate="(nested, siblings) => emit('navigate', nested, siblings)"
    />
    <FieldRow
      v-else
      :entry="entry"
      required
      :description="item.scheme.description"
      @navigate="emit('navigate', entry, [entry])"
    />
  </Section>
</template>
