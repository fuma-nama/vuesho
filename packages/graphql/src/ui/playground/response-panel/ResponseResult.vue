<script setup lang="ts">
import { computed, type PropType } from "vue";
import { panelCodeBlock } from "@vuesho/api-docs/ui/components/playground/panels";
import { ResponseView } from "@vuesho/api-docs/ui/components/playground/result";
import type { PlaygroundResult } from "@vuesho/graphql/playground";
import { ClientCodeBlock } from "../../components/codeblock";
import { ErrorList, getResponseErrors, type ResponseError } from "../errors";

/** A response. Its attributes go to the view. */
const props = defineProps({
  url: { type: String, required: true },
  data: {
    type: Object as PropType<Extract<PlaygroundResult, { type: "response" }>>,
    required: true,
  },
});
const emit = defineEmits<{ clear: [] }>();
const maxHighlightedLength = 5000;
const view = computed(() => {
  const { data } = props;
  let code = data.body;
  let lang = "text";
  let errors: ResponseError[] = [];

  if (data.contentType.includes("json")) {
    lang = "json";
    try {
      const parsed: unknown = JSON.parse(data.body);
      code = JSON.stringify(parsed, null, 2);
      errors = getResponseErrors(parsed);
    } catch {}
  }

  return {
    code,
    lang: code.length > maxHighlightedLength ? "text" : lang,
    errors,
    size: new Blob([data.body]).size,
  };
});
</script>

<template>
  <ResponseView
    :status="data.status"
    :duration="data.time"
    :size="view.size"
    :url="url"
    :headers="data.headers"
    :warning="view.errors.length > 0 && data.status < 300"
    @clear="emit('clear')"
  >
    <div class="flex h-full flex-col">
      <ErrorList
        v-if="view.errors.length > 0"
        :errors="view.errors"
        class="max-h-1/3 shrink-0 overflow-y-auto border-b"
      />
      <div class="min-h-0 flex-1">
        <ClientCodeBlock :lang="view.lang" :code="view.code" :codeblock="panelCodeBlock" />
      </div>
    </div>
  </ResponseView>
</template>
