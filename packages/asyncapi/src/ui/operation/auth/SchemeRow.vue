<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import type { AsyncAPI } from "@vuesho/asyncapi";
import { Markdown } from "../../components/markdown";
import Details from "./Details.vue";
import OAuthFlows from "./OAuthFlows.vue";
import UrlDetail from "./UrlDetail.vue";

const props = defineProps<{ scheme: AsyncAPI.SecuritySchemeObject }>();
const t = useTranslations({ note: "security scheme" });
const scopes = computed(() => props.scheme.scopes ?? []);
const row = computed(() => {
  const { scheme } = props;
  /** Where the credential is sent, like `header` or `query`. */
  let location: string | undefined;
  let name: string;
  /** The format of the value. */
  let format: string | undefined;

  switch (scheme.type) {
    case "httpApiKey":
      location = scheme.in;
      name = scheme.name ?? t("API Key");
      format = "<api-key>";
      break;
    case "apiKey":
      location = scheme.in;
      name = t("API Key");
      break;
    case "http": {
      const type = scheme.scheme?.toLowerCase();
      location = "header";
      name = "Authorization";
      if (type === "basic") format = "Basic <credentials>";
      else if (type === "bearer") format = `Bearer <${scheme.bearerFormat ?? "token"}>`;
      else format = `${scheme.scheme} <credentials>`;
      break;
    }
    case "oauth2":
    case "openIdConnect":
      location = "header";
      name = "Authorization";
      format = "Bearer <token>";
      break;
    case "userPassword":
      name = t("Username and password");
      break;
    case "X509":
      name = t("Client certificate (X.509)");
      break;
    case "symmetricEncryption":
      name = t("Symmetric encryption");
      break;
    case "asymmetricEncryption":
      name = t("Asymmetric encryption");
      break;
    case "plain":
      name = "SASL/PLAIN";
      break;
    case "scramSha256":
      name = "SASL/SCRAM-SHA-256";
      break;
    case "scramSha512":
      name = "SASL/SCRAM-SHA-512";
      break;
    case "gssapi":
      name = "SASL/GSSAPI";
      break;
    default:
      name = scheme.type;
  }

  return { location, name, format };
});
</script>

<template>
  <div class="py-2.5">
    <div class="flex flex-wrap items-center gap-2 not-prose">
      <span
        v-if="row.location"
        class="rounded-md border bg-fd-secondary px-1.5 font-mono text-xs leading-5 text-fd-muted-foreground"
        >{{ row.location }}</span
      >
      <code class="text-[0.8125rem] font-medium text-fd-primary">{{ row.name }}</code>
      <code v-if="row.format" class="text-xs text-fd-muted-foreground">{{ row.format }}</code>
    </div>
    <div
      v-if="scheme.description || scopes.length > 0"
      class="mt-1 prose-no-margin text-fd-muted-foreground"
    >
      <Markdown v-if="scheme.description" :md="scheme.description" />
      <p v-if="scopes.length > 0">{{ t("Scope") }}: <code>{{ scopes.join(", ") }}</code></p>
    </div>
    <Details v-if="scheme.type === 'openIdConnect' && scheme.openIdConnectUrl">
      <UrlDetail :label="t('Discovery URL')" :url="scheme.openIdConnectUrl" />
    </Details>
    <OAuthFlows v-if="scheme.type === 'oauth2' && scheme.flows" :flows="scheme.flows" />
  </div>
</template>
