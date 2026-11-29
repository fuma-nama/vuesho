<script setup lang="ts">
import { computed } from "vue";
import { ParamInput } from "@vuesho/api-docs/ui/components/playground/param-input";
import { getUrlParts, useOperation, useServer } from "@vuesho/asyncapi/client";
import { ServerSelect } from "../components/server-select";

/** The server and the channel address, whose parameters are edited in place and locked while connected. */
defineProps<{ disabled: boolean }>();
const operation = useOperation();
const { servers, server } = useServer();
const parts = computed(() => {
  const [base, path] = getUrlParts(
    servers.value[server.value!.id]!,
    server.value!.variables,
    operation.value.channel.address ?? "",
  );
  return {
    base,
    path: path.split(/(\{[^}]+\})/).map((part, i) => {
      if (i % 2 === 0) return { text: part };
      const name = part.slice(1, -1);
      return { name, item: operation.value.parameters.find((param) => param.name === name) };
    }),
  };
});
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center overflow-x-auto font-mono [scrollbar-width:none]">
    <fieldset :disabled="disabled" class="contents">
      <ServerSelect :label="parts.base" class="min-w-16" />
      <span class="flex shrink-0 items-center whitespace-pre text-fd-foreground">
        <template v-for="(part, i) in parts.path" :key="i">
          <template v-if="'text' in part">{{ part.text }}</template>
          <ParamInput
            v-else
            :field-name="['parameters', part.name]"
            :name="part.name"
            :schema="part.item?.schema"
            :description="part.item?.parameter.description"
          />
        </template>
      </span>
    </fieldset>
  </div>
</template>
