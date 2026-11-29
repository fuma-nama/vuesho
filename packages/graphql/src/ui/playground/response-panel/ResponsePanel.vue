<script setup lang="ts">
import { computed, onMounted, shallowRef, watch, type HTMLAttributes, type PropType } from "vue";
import { cn } from "cn";
import { SendingOverlay } from "@vuesho/api-docs/ui/components/playground/panels";
import { useOperation } from "@vuesho/graphql/client";
import type { Playground } from "@vuesho/graphql/playground";
import { EventLog } from "../events";
import ExampleResponse from "./ExampleResponse.vue";
import RequestCode from "./RequestCode.vue";
import Result from "./Result.vue";

const props = defineProps({
  playground: { type: Object as PropType<Playground>, required: true },
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const operation = useOperation();
const { response, status, log, isSending, url, example, query } = props.playground;
// Generating code is less urgent than typing, so the code trails the editor by a frame, as the deferred value of the
// source does.
const deferredQuery = shallowRef(query.value);
onMounted(() => {
  watch(query, (value, _, onCleanup) => {
    const frame = requestAnimationFrame(() => {
      deferredQuery.value = value;
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
});
const className = computed(() => cn("@container flex min-h-0 flex-col", props.class));
</script>

<template>
  <div :class="className">
    <!-- The code samples send queries and mutations over HTTP. -->
    <RequestCode v-if="operation.kind !== 'subscription'" :url="url" :query="deferredQuery" />
    <div class="relative flex min-h-0 flex-1 flex-col">
      <EventLog
        v-if="operation.kind === 'subscription' && (status !== 'closed' || log.length > 0)"
        :playground="playground"
      />
      <Result
        v-else-if="response"
        :key="response.id"
        :url="response.url"
        :data="response.result"
        class="starting:opacity-0 motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:starting:translate-y-1"
        @clear="playground.clearResponse"
      />
      <ExampleResponse v-else :example="example" />
      <SendingOverlay v-if="isSending" />
    </div>
  </div>
</template>
