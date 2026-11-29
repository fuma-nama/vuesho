<script setup lang="ts">
import type { PropType } from "vue";
import { RequestError } from "@vuesho/api-docs/ui/components/playground/result";
import type { PlaygroundResult } from "@vuesho/graphql/playground";
import ResponseResult from "./ResponseResult.vue";

/** The result of a request: its response, or the error of a request without one. Its attributes go to the view. */
defineProps({
  url: { type: String, required: true },
  data: { type: Object as PropType<PlaygroundResult>, required: true },
});
const emit = defineEmits<{ clear: [] }>();
</script>

<template>
  <RequestError
    v-if="data.type === 'client_error'"
    :message="data.message"
    :url="url"
    @clear="emit('clear')"
  />
  <ResponseResult v-else :url="url" :data="data" @clear="emit('clear')" />
</template>
