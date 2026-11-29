<script setup lang="ts">
import type { PropType } from "vue";
import type { GraphQLEnumType } from "graphql";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { getCustomDirectives } from "@vuesho/graphql/client";
import { DeprecatedLabel, DeprecationReason, Directives } from "../components/directive";
import { Markdown } from "../components/markdown";
import { SectionHeader } from "../components/section";

defineProps({
  type: { type: Object as PropType<GraphQLEnumType>, required: true },
  headingLevel: { type: Number, required: true },
});
const t = useTranslations({ note: "type page" });
const nameClassName = (deprecated: boolean) =>
  cn("text-[0.8125rem] font-medium text-fd-primary", deprecated && "line-through opacity-80");
</script>

<template>
  <SectionHeader id="values" :depth="headingLevel" :title="t('Values')" />
  <div class="rounded-xl border bg-fd-card px-3">
    <div
      v-for="value in type.getValues()"
      :key="value.name"
      class="border-t py-2.5 first:border-t-0"
    >
      <div class="not-prose flex flex-wrap items-center gap-x-2 gap-y-1">
        <code :class="nameClassName(value.deprecationReason != null)">{{ value.name }}</code>
        <DeprecatedLabel v-if="value.deprecationReason != null" />
      </div>
      <div
        v-if="
          value.description ||
          value.deprecationReason ||
          getCustomDirectives(value.astNode).length > 0
        "
        class="mt-1 flex flex-col gap-2 text-fd-muted-foreground"
      >
        <div v-if="value.description" class="prose-no-margin">
          <Markdown :md="value.description" />
        </div>
        <DeprecationReason v-if="value.deprecationReason" :reason="value.deprecationReason" />
        <Directives
          v-if="getCustomDirectives(value.astNode).length > 0"
          :directives="getCustomDirectives(value.astNode)"
        />
      </div>
    </div>
  </div>
</template>
