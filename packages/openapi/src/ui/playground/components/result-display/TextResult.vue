<script setup lang="ts">
import { computed, type PropType } from "vue";
import { panelCodeBlock } from "@vuesho/api-docs/ui/components/playground/panels";
import type { FetchResponseResult } from "@vuesho/openapi/playground";
import { ClientCodeBlock } from "../../../components/codeblock";

const props = defineProps({
  lang: { type: String, required: true },
  data: { type: Object as PropType<FetchResponseResult>, required: true },
});
const code = computed(() => {
  const text = props.data.text();
  if (props.lang !== "json") return text;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
});
</script>

<template>
  <ClientCodeBlock
    :lang="code.length > 5000 ? 'text' : lang"
    :code="code"
    :codeblock="panelCodeBlock"
  />
</template>
