<script setup lang="ts">
import { computed, h, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import {
  ExampleActions,
  ExampleSelect,
  exampleCodeBlock,
  selectCodeUsage,
  useCodeUsageId,
} from "@vuesho/api-docs/ui/components/example";
import { useCodeUsage, useExampleRequests, useOperation } from "@vuesho/openapi/client";
import { ClientCodeBlock } from "../../components/codeblock";
import { Markdown } from "../../components/markdown";

/** The code usages of the selected example request, with a select of their languages. */
const props = withDefaults(
  defineProps<{
    /** The title, or the slot `title`. */
    title?: string;
    /** Selects the example request in place of the title, when there are several. */
    selectExample?: boolean;
    class?: HTMLAttributes["class"];
    viewportClassName?: HTMLAttributes["class"];
  }>(),
  { selectExample: false },
);
const storageKey = "fumadocs_openapi_requests";
const t = useTranslations({ note: "operation page" });
const info = useOperation();
const examples = useExampleRequests();
const selected = useCodeUsageId(storageKey);
const generators = computed(() => info.value.codeUsages.map());
const id = computed(() =>
  selected.value !== null && generators.value.has(selected.value)
    ? selected.value
    : generators.value.keys().next().value,
);
const code = useCodeUsage(() => id.value ?? "");
const items = computed(() =>
  Array.from(generators.value, ([value, item]) => ({
    value,
    label: item.label ?? item.lang,
  })),
);
const example = computed(() =>
  props.selectExample && examples.items.value.length > 1
    ? examples.items.value.find((item) => item.id === examples.selected.value)
    : undefined,
);
const exampleItems = computed(() =>
  examples.items.value.map((item) => ({
    value: item.id,
    label: item.name,
    description: item.description ? () => h(Markdown, { md: item.description! }) : undefined,
  })),
);
const codeblock = computed(() => ({
  title: example.value ? undefined : props.title,
  class: cn(exampleCodeBlock.class, props.class),
  viewportProps: { class: props.viewportClassName },
}));
</script>

<template>
  <ClientCodeBlock
    v-if="id !== undefined"
    :lang="generators.get(id)!.lang"
    :code="code ?? ''"
    :codeblock="codeblock"
  >
    <template v-if="example" #title>
      <ExampleSelect
        :items="exampleItems"
        :value="example.id"
        :aria-label="t('Example request')"
        align="start"
        class="-ms-2 max-w-full text-fd-foreground"
        @update:value="examples.select"
      />
    </template>
    <template v-else-if="$slots.title" #title><slot name="title" /></template>
    <template #actions="actions">
      <ExampleActions v-bind="actions">
        <ExampleSelect
          :items="items"
          :value="id"
          :aria-label="t('Code language')"
          @update:value="(value) => selectCodeUsage(storageKey, value)"
        />
      </ExampleActions>
    </template>
  </ClientCodeBlock>
</template>
