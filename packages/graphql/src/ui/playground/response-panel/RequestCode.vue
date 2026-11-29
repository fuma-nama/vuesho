<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { ExampleActions, ExampleSelect } from "@vuesho/api-docs/ui/components/example";
import { panelTopCodeBlock } from "@vuesho/api-docs/ui/components/playground/panels";
import { useRenderContext } from "@vuesho/graphql/client";
import { useRequestValues } from "@vuesho/graphql/playground";
import {
  codeUsageHeaders,
  selectCodeUsage,
  useCodeUsageId,
  useEndpointUrl,
} from "../../components/code-usage";
import { ClientCodeBlock } from "../../components/codeblock";

/** The request of the form as code, in the language selected on the page. */
const props = defineProps<{ url: string; query: string }>();
const t = useTranslations({ note: "graphql playground" });
const { codeUsages } = useRenderContext();
const generators = codeUsages.map();
const selected = useCodeUsageId();
const endpoint = useEndpointUrl(() => props.url);
const values = useRequestValues();
const id = computed(() =>
  selected.value !== null && generators.has(selected.value)
    ? selected.value
    : generators.keys().next().value,
);
const generator = computed(() => (id.value === undefined ? undefined : generators.get(id.value)));
const code = computed(() => {
  if (!generator.value) return "";
  const { variables, headers } = values.value;
  return generator.value.generate(
    {
      url: endpoint.value,
      query: props.query,
      variables: variables as Record<string, unknown> | undefined,
      headers: codeUsageHeaders(headers),
    },
    undefined,
  );
});
const items = computed(() =>
  Array.from(generators, ([value, item]) => ({ value, label: item.label ?? item.lang })),
);
const codeblock = computed(() => ({
  ...panelTopCodeBlock,
  title: t("Request"),
  viewportProps: { class: "max-h-[min(18rem,30vh)]" },
}));
</script>

<template>
  <ClientCodeBlock
    v-if="id !== undefined && generator"
    :lang="generator.lang"
    :code="code"
    :codeblock="codeblock"
  >
    <template #actions="actions">
      <ExampleActions v-bind="actions">
        <ExampleSelect :items="items" :value="id" @update:value="selectCodeUsage" />
      </ExampleActions>
    </template>
  </ClientCodeBlock>
</template>
