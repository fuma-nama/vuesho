<script setup lang="ts">
import type { PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { Spinner } from "@vuesho/api-docs/ui/components/spinner";
import { useOpenIdConnectFlows, type AuthField } from "@vuesho/openapi/playground";
import OAuthForm from "./OAuthForm.vue";

/** The flows of an OpenID Connect scheme come from its configuration, loaded once mounted. */
const props = defineProps({
  field: { type: Object as PropType<AuthField>, required: true },
  configUrl: { type: String, required: true },
  close: { type: Function as PropType<() => void>, required: true },
});
const t = useTranslations({ note: "OAuth dialog" });
const result = useOpenIdConnectFlows(() => props.configUrl);
</script>

<template>
  <p
    v-if="!result"
    class="flex items-center gap-1.5 border-b px-4 py-2.5 text-xs text-fd-muted-foreground"
  >
    <Spinner class="size-3" />
    {{ t("Loading the OpenID Connect configuration...") }}
  </p>
  <OAuthForm v-else-if="result.flows" :field="field" :flows="result.flows" :close="close" />
  <div v-else class="border-b px-4 py-2.5 text-xs">
    <p class="font-medium text-red-400">
      {{ t("Failed to load the OpenID Connect configuration") }}
    </p>
    <p class="text-fd-muted-foreground">{{ String(result.error) }}</p>
  </div>
</template>
