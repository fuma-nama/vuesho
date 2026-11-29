<script setup lang="ts">
import type { PropType } from "vue";
import type { GraphQLEnumType } from "graphql";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { chipClassName, DetailsPopover, detailsMarkdownClassName } from "../components/chip";
import { DeprecatedLabel, DeprecationReason } from "../components/directive";
import { Markdown } from "../components/markdown";

/** The values of an enum as chips. A value with a description or a deprecation opens them. */
defineProps({
  type: { type: Object as PropType<GraphQLEnumType>, required: true },
});
const t = useTranslations({ note: "graphql schema ui" });
const deprecatedClassName = (deprecated: boolean) => (deprecated ? "line-through" : undefined);
const nameClassName = (deprecated: boolean) =>
  cn("font-mono text-[0.8125rem] font-medium", deprecatedClassName(deprecated));
const descriptionClassName = cn("mt-1.5", detailsMarkdownClassName);
</script>

<template>
  <div class="not-prose flex w-full flex-wrap items-center gap-1.5 text-xs">
    {{ t("Value in")
    }}<template v-for="value in type.getValues()" :key="value.name">
      <code v-if="!value.description && value.deprecationReason == null" :class="chipClassName">{{
        value.name
      }}</code>
      <DetailsPopover v-else :class="deprecatedClassName(value.deprecationReason != null)">
        <template #default>{{ value.name }}</template>
        <template #details>
          <p class="flex flex-wrap items-baseline gap-x-2">
            <span :class="nameClassName(value.deprecationReason != null)">{{ value.name }}</span>
            <DeprecatedLabel v-if="value.deprecationReason != null" />
          </p>
          <div v-if="value.description" :class="descriptionClassName">
            <Markdown :md="value.description" />
          </div>
          <DeprecationReason
            v-if="value.deprecationReason"
            :reason="value.deprecationReason"
            class="mt-1.5 text-xs leading-relaxed"
          />
        </template>
      </DetailsPopover>
    </template>
  </div>
</template>
