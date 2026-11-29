<script setup lang="ts">
import { computed, type Component } from "vue";
import { isEnumType, isLeafType, isScalarType } from "graphql";
import { ExternalLink } from "../icons";
import { useTranslations } from "vuesho/ui/translate";
import { AnchorSection } from "@vuesho/api-docs/ui/auto-anchor";
import { exampleCodeBlock } from "@vuesho/api-docs/ui/components/example";
import {
  printDefinition,
  useNamedType,
  useRenderContext,
  type SchemaViewRoot,
} from "@vuesho/graphql/client";
import { ClientCodeBlock } from "../components/codeblock";
import { DirectiveRow } from "../components/directive";
import { Heading } from "../components/heading";
import { Markdown } from "../components/markdown";
import { SchemaUI } from "../components/schema";
import { SectionHeader } from "../components/section";
import { TypeHead } from "../components/type-annotation";
import DefaultTypeLayout from "./DefaultTypeLayout.vue";
import EnumValues from "./EnumValues.vue";
import Usages from "./Usages.vue";

// With the titles of several items, the ids of the sections are unique on the page. The anchor of the type itself is
// its heading.
const props = defineProps<{ showTitle: boolean; showDescription: boolean }>();
const t = useTranslations({ note: "type page" });
const ctx = useRenderContext();
const info = useNamedType();
// The page documents the type, and the Schema UI lists its fields.
const root = computed<SchemaViewRoot>(() => ({ type: info.value.type, description: "" }));
const sdl = computed(() => printDefinition(info.value.type));
const headingLevel = computed(() => (props.showTitle ? 3 : 2));
const union = computed(() => info.value.kind === "union");
const fieldsId = computed(() => (union.value ? "possible-types" : "fields"));
const layout = computed<Component>(() => ctx.components.TypeLayout ?? DefaultTypeLayout);
</script>

<template>
  <AnchorSection :segments="showTitle ? [info.name] : []">
    <component :is="layout" :type="info.type" :kind="info.kind">
      <template v-if="showTitle" #header>
        <Heading id="" :depth="2" class="mt-0! mb-4">{{ info.name }}</Heading>
      </template>
      <template #definition>
        <div class="not-prose rounded-xl border bg-fd-card text-sm text-fd-card-foreground">
          <div class="flex min-h-11 items-start gap-3 p-1.5 ps-3.5">
            <div class="flex min-w-0 flex-1 items-baseline gap-3 py-1.5 text-[0.8125rem] leading-5">
              <TypeHead :type="info.type" />
            </div>
            <a
              v-if="isScalarType(info.type) && info.type.specifiedByURL"
              :href="info.type.specifiedByURL"
              target="_blank"
              rel="noreferrer noopener"
              class="inline-flex h-8 shrink-0 items-center gap-1.5 pe-2 text-fd-muted-foreground transition-colors hover:text-fd-accent-foreground"
            >
              <ExternalLink class="size-3.5" />
              {{ t("Specification") }}
            </a>
          </div>
          <DirectiveRow :directives="info.directives" />
        </div>
      </template>
      <template v-if="showDescription && info.type.description" #description>
        <div class="prose-no-margin"><Markdown :md="info.type.description" /></div>
      </template>
      <template v-if="!isLeafType(info.type)" #fields>
        <SectionHeader
          :id="fieldsId"
          :depth="headingLevel"
          :title="union ? t('Possible Types') : t('Fields')"
        />
        <AnchorSection :segments="[fieldsId]">
          <SchemaUI :client="{ name: union ? 'types' : 'fields', as: 'body' }" :root="root" />
        </AnchorSection>
      </template>
      <template v-if="isEnumType(info.type)" #values>
        <EnumValues :type="info.type" :heading-level="headingLevel" />
      </template>
      <template #usages>
        <Usages :heading-level="headingLevel" />
      </template>
      <template #sdl>
        <ClientCodeBlock
          lang="graphql"
          :code="sdl"
          :codeblock="{ ...exampleCodeBlock, title: 'SDL' }"
        />
      </template>
    </component>
  </AnchorSection>
</template>
