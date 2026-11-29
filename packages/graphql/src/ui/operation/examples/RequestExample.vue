<script setup lang="ts">
import { computed, h } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import {
  captionCodeBlock,
  cardCodeBlock,
  exampleCardClassName,
  ExampleHeader,
  ExampleSelect,
} from "@vuesho/api-docs/ui/components/example";
import { useOperation, useRenderContext, type OperationExample } from "@vuesho/graphql/client";
import {
  codeUsageHeaders,
  selectCodeUsage,
  useCodeUsageId,
  useEndpointUrl,
} from "../../components/code-usage";
import { ClientCodeBlock } from "../../components/codeblock";
import { Markdown } from "../../components/markdown";

const props = defineProps<{ example: OperationExample }>();
const t = useTranslations({ note: "operation page" });
const { codeUsages, playground } = useRenderContext();
const operation = useOperation();
const url = useEndpointUrl(() => playground?.url);
const id = useCodeUsageId();
/** The code usage of the GraphQL document itself. */
const graphqlId = "graphql";
const generators = codeUsages.map();

const languages = computed(() => {
  const out = [{ value: graphqlId, label: "GraphQL" }];
  // The code samples send HTTP POST requests, which subscriptions don't use.
  if (operation.value.kind !== "subscription") {
    for (const [key, item] of generators) out.push({ value: key, label: item.label ?? item.lang });
  }
  return out;
});
const value = computed(() =>
  operation.value.kind !== "subscription" && id.value !== null && generators.has(id.value)
    ? id.value
    : graphqlId,
);
const generator = computed(() => generators.get(value.value));
const code = computed(() => {
  if (!generator.value) return props.example.query;
  const headers = codeUsageHeaders(playground?.headers);
  return generator.value.generate(
    {
      url: url.value,
      query: props.example.query,
      variables: props.example.variables,
      headers,
    },
    undefined,
  );
});
const variables = computed(
  () => props.example.variables && JSON.stringify(props.example.variables, null, 2),
);
const variablesCodeBlock = computed(() => ({
  title: t("Variables"),
  // The query scrolls before its variables.
  class: `${captionCodeBlock.class} shrink-0`,
  viewportProps: { class: "max-h-60" },
}));
const exampleItems = computed(() =>
  operation.value.examples.map((item, i) => ({
    value: String(i),
    label: item.name ?? t("Example Request"),
    description: item.description ? () => h(Markdown, { md: item.description! }) : undefined,
  })),
);
</script>

<template>
  <div :class="exampleCardClassName">
    <ExampleHeader
      :title="operation.examples.length === 1 ? (example.name ?? t('Example Request')) : undefined"
      :copy="code"
    >
      <template v-if="example.description" #description>
        <div class="-mt-1.5 pe-2.5 pb-2.5 prose prose-xs prose-no-margin text-fd-muted-foreground">
          <Markdown :md="example.description" />
        </div>
      </template>
      <ExampleSelect
        v-if="operation.examples.length > 1"
        :items="exampleItems"
        :value="String(operation.selected)"
        align="start"
        class="-ms-2 me-auto max-w-none min-w-0 shrink text-fd-foreground"
        @update:value="(next) => operation.select(Number(next))"
      />
      <ExampleSelect :items="languages" :value="value" @update:value="selectCodeUsage" />
    </ExampleHeader>
    <ClientCodeBlock
      v-if="generator"
      :lang="generator.lang"
      :code="code"
      :codeblock="cardCodeBlock"
    />
    <template v-else>
      <ClientCodeBlock lang="graphql" :code="code" :codeblock="cardCodeBlock" />
      <ClientCodeBlock
        v-if="variables !== undefined"
        lang="json"
        :code="variables"
        :codeblock="variablesCodeBlock"
      />
    </template>
  </div>
</template>
