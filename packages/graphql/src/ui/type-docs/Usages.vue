<script setup lang="ts">
import { computed } from "vue";
import type { GraphQLNamedType } from "graphql";
import { useTranslations } from "vuesho/ui/translate";
import { useNamedType, type FieldRef, type OperationRef } from "@vuesho/graphql/client";
import { SectionHeader } from "../components/section";
import { TypeLink } from "../components/type-annotation";
import FieldUsage from "./FieldUsage.vue";
import OperationUsage from "./OperationUsage.vue";

/** Where the type is used, and the implementations of an interface. */
defineProps<{ headingLevel: number }>();
const t = useTranslations({ note: "type page" });
const info = useNamedType();

type Row = { label: string } & (
  | { types: readonly GraphQLNamedType[] }
  | { operations: OperationRef[] }
  | { fields: FieldRef[] }
);
const rows = computed<Row[]>(() => {
  const { implementedBy, unions, usages } = info.value.relations;
  return [
    { label: t("Implemented by"), types: implementedBy },
    { label: t("Member of"), types: unions },
    { label: t("Returned by"), operations: usages.returnedBy },
    { label: t("Input for"), operations: usages.inputFor },
    { label: t("Field of"), fields: usages.memberOf },
    { label: t("Argument of"), fields: usages.argumentOf },
  ];
});
const lengthOf = (row: Row) =>
  ("types" in row ? row.types : "operations" in row ? row.operations : row.fields).length;
</script>

<template>
  <template v-if="rows.some((row) => lengthOf(row) > 0)">
    <SectionHeader id="usages" :depth="headingLevel" :title="t('Usages')" />
    <dl class="not-prose rounded-xl border bg-fd-card px-3 text-[0.8125rem]">
      <template v-for="row in rows" :key="row.label">
        <div
          v-if="lengthOf(row) > 0"
          class="grid grid-cols-1 gap-1 border-t py-2.5 first:border-t-0 @sm:grid-cols-[8rem_minmax(0,1fr)] @sm:gap-3"
        >
          <dt class="text-fd-muted-foreground">{{ row.label }}</dt>
          <dd class="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
            <template v-if="'types' in row">
              <code v-for="type in row.types" :key="type.name"><TypeLink :name="type.name" /></code>
            </template>
            <template v-else-if="'operations' in row">
              <OperationUsage
                v-for="item in row.operations"
                :key="`${item.kind}:${item.name}`"
                :item="item"
              />
            </template>
            <template v-else>
              <FieldUsage
                v-for="item in row.fields"
                :key="`${item.parent}.${item.field}`"
                :item="item"
              />
            </template>
          </dd>
        </div>
      </template>
    </dl>
  </template>
</template>
