<script setup lang="ts">
import { computed, type Component, type HTMLAttributes, type PropType } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import {
  panelTopCodeBlock,
  SendingOverlay,
} from "@vuesho/api-docs/ui/components/playground/panels";
import type { PlaygroundResponse, ResultDisplayProps } from "@vuesho/openapi/playground";
import { CodeUsages } from "../../../operation/usage-tabs";
import { DefaultResultDisplay } from "../result-display";
import ResponseExamples from "./ResponseExamples.vue";

const props = defineProps({
  response: { type: Object as PropType<PlaygroundResponse>, default: undefined },
  loading: { type: Boolean, required: true },
  ResultDisplay: {
    type: [Object, Function] as PropType<Component<ResultDisplayProps>>,
    default: DefaultResultDisplay,
  },
  class: { type: [String, Array, Object] as PropType<HTMLAttributes["class"]>, default: undefined },
});
const emit = defineEmits<{ reset: [] }>();
const t = useTranslations({ note: "playground" });
const className = computed(() => cn("@container flex min-h-0 flex-col", props.class));
const reset = () => emit("reset");
</script>

<template>
  <div :class="className">
    <CodeUsages
      :title="t('Request')"
      :class="panelTopCodeBlock.class"
      viewport-class-name="max-h-[min(18rem,30vh)]"
    />
    <div class="relative flex min-h-0 flex-1 flex-col">
      <component
        :is="ResultDisplay"
        v-if="response"
        :key="response.id"
        :data="response.result"
        :reset="reset"
        class="starting:opacity-0 motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:starting:translate-y-1"
      />
      <ResponseExamples v-else />
      <SendingOverlay v-if="loading" />
    </div>
  </div>
</template>
