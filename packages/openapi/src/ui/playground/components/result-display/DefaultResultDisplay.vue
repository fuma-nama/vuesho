<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { RequestError } from "@vuesho/api-docs/ui/components/playground/result";
import type { FetchResult } from "@vuesho/openapi/playground";
import ResponseResult from "./ResponseResult.vue";

/** The result of a request. Its attributes go to the root, like `class`. */
defineProps<{ data: FetchResult; reset: () => void } & /* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <RequestError
    v-if="data.type === 'client_error'"
    :message="data.message"
    :url="data.url"
    @clear="reset()"
  />
  <ResponseResult v-else :data="data" :reset="reset" />
</template>
