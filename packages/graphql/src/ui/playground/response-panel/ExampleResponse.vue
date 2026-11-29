<script setup lang="ts">
import type { PropType } from "vue";
import { Radio, SendHorizontal } from "../../icons";
import { useTranslations } from "vuesho/ui/translate";
import { panelCodeBlock, Placeholder } from "@vuesho/api-docs/ui/components/playground/panels";
import { useOperation, type OperationExample } from "@vuesho/graphql/client";
import { ClientCodeBlock } from "../../components/codeblock";

defineProps({
  example: { type: Object as PropType<OperationExample>, default: undefined },
});
const t = useTranslations({ note: "graphql playground" });
const operation = useOperation();
</script>

<template>
  <template v-if="!example">
    <Placeholder v-if="operation.kind === 'subscription'" :icon="Radio">{{
      t("Subscribe to see its events.")
    }}</Placeholder>
    <Placeholder v-else :icon="SendHorizontal">{{
      t("Send a request to see its response.")
    }}</Placeholder>
  </template>
  <div v-else class="min-h-0 flex-1">
    <ClientCodeBlock
      lang="json"
      :code="JSON.stringify(example.response, null, 2)"
      :codeblock="{ ...panelCodeBlock, title: t('Example Response') }"
    />
  </div>
</template>
