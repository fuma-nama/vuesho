<script setup lang="ts">
import type { PropType } from "vue";
import type { AuthField } from "@vuesho/openapi/playground";
import { Markdown } from "../../../components/markdown";
import OAuthForm from "./OAuthForm.vue";
import OpenIdConnectForm from "./OpenIdConnectForm.vue";

/** Gets the access token of an OAuth 2.0 or OpenID Connect scheme. */
defineProps({
  field: { type: Object as PropType<AuthField>, required: true },
  close: { type: Function as PropType<() => void>, required: true },
});
</script>

<template>
  <div
    v-if="field.scheme.description"
    class="border-b px-4 py-2.5 text-xs text-fd-muted-foreground [&_a]:underline"
  >
    <Markdown :md="field.scheme.description" />
  </div>
  <OpenIdConnectForm
    v-if="field.scheme.type === 'openIdConnect'"
    :field="field"
    :config-url="field.scheme.openIdConnectUrl!"
    :close="close"
  />
  <OAuthForm
    v-else
    :field="field"
    :flows="(field.scheme.type === 'oauth2' && field.scheme.flows) || {}"
    :close="close"
  />
</template>
