<script setup lang="ts">
import { computed, type PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import type { SecuritySchemeObject } from "@vuesho/openapi";
import { Markdown } from "../components/markdown";

const props = defineProps({
  scheme: { type: Object as PropType<SecuritySchemeObject>, required: true },
  scopes: { type: Array as PropType<string[]>, required: true },
});
const t = useTranslations({ note: "security scheme" });

/** The name, the type and the location of the scheme, or `undefined` for a type it doesn't know. */
const info = computed(() => {
  const { scheme } = props;
  let name = t("Authorization");
  let type: string | undefined = t("Bearer <token>");
  let location = "header";

  switch (scheme.type) {
    case "apiKey":
      name = scheme.name!;
      type = "<token>";
      location = scheme.in!;
      break;
    case "mutualTLS":
      name = t("Client certificate");
      type = undefined;
      location = "tls";
      break;
    case "http": {
      // Auth schemes are case-insensitive (RFC 7235).
      const auth = scheme.scheme?.toLowerCase();
      if (auth === "basic") type = t("Basic <token>");
      else if (auth === "bearer" && scheme.bearerFormat) type = `Bearer <${scheme.bearerFormat}>`;
      else if (scheme.scheme && auth !== "bearer")
        type = `${scheme.scheme[0]!.toUpperCase()}${scheme.scheme.slice(1)} <token>`;
      break;
    }
    case "oauth2":
    case "openIdConnect":
      break;
    default:
      return;
  }

  return { name, type, location };
});
const configUrl = computed(() =>
  props.scheme.type === "openIdConnect" ? props.scheme.openIdConnectUrl : undefined,
);
</script>

<template>
  <div v-if="info" class="border-t py-2.5 first:border-t-0">
    <div class="flex flex-wrap items-center gap-2 not-prose">
      <span
        class="rounded-md border bg-fd-secondary px-1.5 font-mono text-xs leading-5 text-fd-muted-foreground"
      >
        {{ info.location }}
      </span>
      <code class="text-[0.8125rem] font-medium text-fd-primary">{{ info.name }}</code>
      <code v-if="info.type" class="text-xs text-fd-muted-foreground">{{ info.type }}</code>
      <Badge v-if="scheme.deprecated" color="red" class="text-xs">{{ t("Deprecated") }}</Badge>
    </div>
    <div
      v-if="scheme.description || scopes.length > 0 || configUrl"
      class="mt-1 wrap-break-word prose-no-margin text-fd-muted-foreground"
    >
      <Markdown v-if="scheme.description" :md="scheme.description" />
      <p v-if="configUrl">{{ t("OpenID Connect") }}: <code>{{ configUrl }}</code></p>
      <p v-if="scopes.length > 0">{{ t("Scope") }}: <code>{{ scopes.join(", ") }}</code></p>
    </div>
  </div>
</template>
