<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";

/** `@deprecated` on an enum value, like the label of the Schema UI. */
const t = useTranslations({ note: "graphql schema ui" });
</script>

<template>
  <span class="shrink-0 font-mono text-xs text-yellow-600 dark:text-yellow-400">{{
    t("Deprecated")
  }}</span>
</template>
