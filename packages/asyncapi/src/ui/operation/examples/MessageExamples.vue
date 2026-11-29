<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import {
  cardCodeBlock,
  exampleCardClassName,
  ExampleHeader,
  ExampleSelect,
} from "@vuesho/api-docs/ui/components/example";
import type { OperationMessage } from "@vuesho/asyncapi/client";
import { ClientCodeBlock } from "../../components/codeblock";
import type { Part } from "./types";

/**
 * The examples of a message beside its schemas, one at a time, with its name and summary on top.
 */
const props = defineProps<{ item: OperationMessage }>();
const t = useTranslations({ note: "message example" });
const selected = shallowRef(0);
const selectedPart = shallowRef<Part>("payload");
const className = `${exampleCardClassName} not-prose @4xl:w-[400px] @4xl:shrink-0`;
const examples = computed(() => props.item.examples);
const example = computed(() => examples.value[selected.value] ?? examples.value[0]);
const parts = computed(() => {
  const out: { value: Part; label: string }[] = [];
  if (example.value?.payload !== undefined) out.push({ value: "payload", label: t("Payload") });
  if (example.value?.headers !== undefined) out.push({ value: "headers", label: t("Headers") });
  return out;
});
const part = computed(
  () => parts.value.find((item) => item.value === selectedPart.value) ?? parts.value[0]!,
);
const shown = computed(() => {
  const value = example.value![part.value.value];
  const json = typeof value !== "string";
  return { json, code: json ? JSON.stringify(value, null, 2) : value };
});
// An example generated from the schemas has no name of its own, and the header is as tall as the first row of the
// cards of the schemas beside it.
const exampleItems = computed(() =>
  examples.value.map((item, i) => ({
    value: String(i),
    label: item.name,
    description: item.description,
  })),
);
</script>

<template>
  <div v-if="example" :class="className">
    <ExampleHeader
      :title="
        examples.length === 1 ? (example.id === 'default' ? t('Example') : example.name) : undefined
      "
      :copy="shown.code"
      class="h-9"
    >
      <template v-if="example.description" #description>
        <p class="-mt-1.5 pe-2.5 pb-2 text-xs">{{ example.description }}</p>
      </template>
      <ExampleSelect
        v-if="examples.length > 1"
        :items="exampleItems"
        :value="String(selected)"
        align="start"
        class="-ms-2 me-auto max-w-none min-w-0 shrink text-fd-foreground"
        @update:value="(v) => (selected = Number(v))"
      />
      <ExampleSelect
        v-if="parts.length > 1"
        :items="parts"
        :value="part.value"
        @update:value="(v) => (selectedPart = v as Part)"
      />
    </ExampleHeader>
    <ClientCodeBlock
      :lang="shown.json ? 'json' : 'text'"
      :code="shown.code"
      :codeblock="cardCodeBlock"
    />
  </div>
</template>
