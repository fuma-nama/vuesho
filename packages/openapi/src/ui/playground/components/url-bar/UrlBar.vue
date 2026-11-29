<script setup lang="ts">
import { computed, type PropType } from "vue";
import { cn } from "cn";
import { ParamInput } from "@vuesho/api-docs/ui/components/playground/param-input";
import { SendButton } from "@vuesho/api-docs/ui/components/playground/panels";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import type { ParameterObject } from "@vuesho/openapi";
import { MethodLabel } from "../../../components/method-label";
import ServerSelect from "../server-select";

const props = defineProps({
  method: { type: String, required: true },
  route: { type: String, required: true },
  /** The path parameters, edited inline. */
  parameters: { type: Array as PropType<ParameterObject[]>, required: true },
  deprecated: { type: Boolean, default: false },
  loading: { type: Boolean, required: true },
});
const routeClassName = computed(() =>
  cn(
    "flex shrink-0 items-center whitespace-pre text-fd-foreground",
    props.deprecated && "line-through",
  ),
);
// The text of the route, split around its parameters.
const parts = computed(() =>
  props.route.split(/(\{[^}]+\})/).map((part) => {
    if (!part.startsWith("{") || !part.endsWith("}")) return { text: part };
    const name = part.slice(1, -1);
    const param = props.parameters.find((p) => p.name === name);

    return {
      name,
      schema: param?.schema as JsonSchema | undefined,
      description: param?.description,
    };
  }),
);
</script>

<template>
  <div class="flex items-center gap-2">
    <div
      class="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-xl border bg-fd-card ps-1 pe-2 text-[0.8125rem]"
    >
      <MethodLabel :method="method" class="shrink-0 rounded-lg bg-current/10 px-2 py-1 text-xs" />
      <div
        class="flex min-w-0 flex-1 items-center overflow-x-auto font-mono [scrollbar-width:none]"
      >
        <ServerSelect class="min-w-16" />
        <div :class="routeClassName">
          <template v-for="(part, i) in parts" :key="i">
            <template v-if="part.name === undefined">{{ part.text }}</template>
            <ParamInput
              v-else
              :field-name="['path', part.name]"
              :name="part.name"
              :schema="part.schema"
              :description="part.description"
            />
          </template>
        </div>
      </div>
    </div>
    <SendButton :sending="loading" />
  </div>
</template>
