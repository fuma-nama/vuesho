<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { exampleCodeBlock } from "@vuesho/api-docs/ui/components/example";
import { useOperation } from "@vuesho/graphql/client";
import { ClientCodeBlock } from "../../components/codeblock";
import RequestExample from "./RequestExample.vue";

/** The request of the selected example and its response. */
const t = useTranslations({ note: "operation page" });
const operation = useOperation();
const example = computed(() => operation.value.examples.at(operation.value.selected));
const response = computed(
  () => example.value?.response !== undefined && JSON.stringify(example.value.response, null, 2),
);
</script>

<template>
  <div v-if="example" class="flex min-h-0 flex-col gap-4">
    <RequestExample :example="example" />
    <ClientCodeBlock
      v-if="response"
      lang="json"
      :code="response"
      :codeblock="{ ...exampleCodeBlock, title: t('Example Response') }"
    />
  </div>
</template>
