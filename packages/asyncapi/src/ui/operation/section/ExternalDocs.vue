<script setup lang="ts">
import { computed } from "vue";
import { ExternalLink } from "../../icons";
import { useTranslations } from "vuesho/ui/translate";
import { dereference } from "@vuesho/api-docs/json-schema";
import type { AsyncAPI } from "@vuesho/asyncapi";

const props = defineProps<{
  docs: AsyncAPI.ExternalDocumentationObject | AsyncAPI.ReferenceObject | undefined;
}>();
const t = useTranslations({ note: "external documentation" });
const resolved = computed(() => dereference(props.docs));
</script>

<template>
  <a
    v-if="resolved"
    :href="resolved.url"
    target="_blank"
    rel="noreferrer noopener"
    class="not-prose inline-flex items-center gap-1.5 text-sm text-fd-muted-foreground transition-colors hover:text-fd-accent-foreground"
  >
    <ExternalLink class="size-3.5" />
    {{ resolved.description ?? t("Documentation") }}
  </a>
</template>
