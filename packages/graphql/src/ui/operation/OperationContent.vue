<script setup lang="ts">
import { computed, defineAsyncComponent, type Component } from "vue";
import { getNamedType, isLeafType, isNonNullType, isRequiredArgument } from "graphql";
import { useTranslations } from "vuesho/ui/translate";
import { Callout } from "vuesho/ui/components/callout";
import { AnchorSection } from "@vuesho/api-docs/ui/auto-anchor";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import {
  useGraphQL,
  useOperation,
  useRenderContext,
  type SchemaViewRoot,
} from "@vuesho/graphql/client";
import { Heading } from "../components/heading";
import { Markdown } from "../components/markdown";
import { SchemaUI } from "../components/schema";
import { SectionHeader } from "../components/section";
import { OperationBar } from "./bar";
import { OperationExamples } from "./examples";
import DefaultOperationLayout from "./DefaultOperationLayout.vue";

// The playground loads lazily, and the operation bar shows meanwhile.
const OperationPlayground = defineAsyncComponent({
  loader: () => import("../playground").then((mod) => mod.OperationPlayground),
  loadingComponent: OperationBar,
  delay: 0,
});

// With the titles of several items, the ids of the sections are unique on the page. The anchor of the operation
// itself is its heading, and a deprecated operation's callout has no title when the badge of the title says it.
const props = defineProps<{ showTitle: boolean; showDescription: boolean }>();
const t = useTranslations({ note: "operation page" });
const ctx = useRenderContext();
const graphql = useGraphQL();
const operation = useOperation();
const returns = computed<SchemaViewRoot>(() => ({ type: operation.value.field.type }));
const headingLevel = computed(() => (props.showTitle ? 3 : 2));
const hasPlayground = Boolean(
  ctx.playground && (ctx.playground.url != null || ctx.playground.fetcher),
);
const layout = computed<Component>(() => ctx.components.OperationLayout ?? DefaultOperationLayout);
const rootName = computed(() => graphql.value.schema.getRootType(operation.value.kind)!.name);
const leaf = computed(() => isLeafType(getNamedType(operation.value.field.type)));
</script>

<template>
  <AnchorSection :segments="showTitle ? [operation.title] : []">
    <component :is="layout" :operation="operation.field" :kind="operation.kind">
      <template v-if="showTitle" #header>
        <div class="mb-4 flex items-center justify-between gap-2">
          <Heading id="" :depth="2" class="my-0!">{{ operation.title }}</Heading>
          <Badge
            v-if="operation.field.deprecationReason != null"
            color="yellow"
            class="text-xs not-prose"
          >
            {{ t("Deprecated") }}
          </Badge>
        </div>
      </template>
      <template v-if="showDescription && operation.field.description" #description>
        <div class="prose-no-margin"><Markdown :md="operation.field.description" /></div>
      </template>
      <template v-if="operation.field.deprecationReason != null" #deprecated>
        <Callout type="warn" :title="showTitle ? undefined : t('Deprecated')" class="mt-0!">
          <Markdown :md="operation.field.deprecationReason" />
        </Callout>
      </template>
      <template #playground>
        <component
          :is="ctx.components.Playground"
          v-if="ctx.components.Playground"
          :kind="operation.kind"
          :name="operation.name"
          :operation="operation.field"
        />
        <OperationPlayground v-else-if="hasPlayground" />
        <OperationBar v-else />
      </template>
      <template v-if="operation.field.args.length > 0" #arguments>
        <SectionHeader id="arguments" :depth="headingLevel" :title="t('Arguments')" />
        <AnchorSection :segments="['arguments']">
          <div class="rounded-xl border bg-fd-card px-3">
            <SchemaUI
              v-for="arg in operation.field.args"
              :key="arg.name"
              :client="{ name: arg.name, required: isRequiredArgument(arg) }"
              :root="`${rootName}.${operation.name}(${arg.name}:)`"
            />
          </div>
        </AnchorSection>
      </template>
      <template #returns>
        <SectionHeader id="returns" :depth="headingLevel" :title="t('Returns')" />
        <AnchorSection :segments="['returns']">
          <div v-if="leaf" class="rounded-xl border bg-fd-card px-3">
            <SchemaUI
              :client="{
                name: operation.field.name,
                required: isNonNullType(operation.field.type),
              }"
              :root="returns"
            />
          </div>
          <SchemaUI v-else :client="{ name: operation.field.name, as: 'body' }" :root="returns" />
        </AnchorSection>
      </template>
      <template #example>
        <OperationExamples />
      </template>
    </component>
  </AnchorSection>
</template>
