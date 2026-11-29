<script setup lang="ts">
import type { PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { useDataEngine } from "@vuesho/stf";
import { Spinner } from "@vuesho/api-docs/ui/components/spinner";
import { useQuery } from "../../../utils/use-query";
import {
  finishOAuthFlow,
  useAuthRedirect,
  type AuthField,
  type AuthRenderProps,
} from "@vuesho/openapi/playground";
import OAuthPanel from "./OAuthPanel.vue";

const props = defineProps({
  field: { type: Object as PropType<AuthField>, required: true },
  Value: { type: [Object, Function] as PropType<AuthRenderProps["Value"]>, required: true },
  Panel: { type: [Object, Function] as PropType<AuthRenderProps["Panel"]>, required: true },
});
const t = useTranslations({ note: "playground" });
const engine = useDataEngine();
const { start, isLoading, error } = useQuery(async (token: Promise<string> | string) => {
  engine.value.update(props.field.fieldName, await token);
});

useAuthRedirect(
  () => props.field,
  (url, data) => {
    const token = finishOAuthFlow(url, data);
    if (token !== undefined) void start(token);
  },
);
</script>

<template>
  <component
    :is="Value"
    name="Authorization"
    type="header"
    :description="field.scheme.description"
  />
  <p
    v-if="isLoading"
    class="flex items-center gap-1.5 border-b px-4 py-2.5 text-xs text-fd-muted-foreground"
  >
    <Spinner class="size-3" />
    {{ t("Fetching token...") }}
  </p>
  <div v-if="error != null" class="border-b px-4 py-2.5 text-xs">
    <p class="font-medium text-red-400">{{ t("Failed to fetch token") }}</p>
    <p class="text-fd-muted-foreground">{{ String(error) }}</p>
  </div>
  <component :is="Panel" :title="t('Authorize')" :component="OAuthPanel" />
</template>
