<script setup lang="ts">
import type { DirectiveNode } from "graphql";
import { useTranslations } from "vuesho/ui/translate";
import Directives from "./Directives.vue";

/** The directives applied to an operation or a type, a row of its bar. */
defineProps<{ directives: readonly DirectiveNode[] }>();
const t = useTranslations({ note: "graphql schema ui" });
</script>

<template>
  <div
    v-if="directives.length > 0"
    class="flex min-h-9 flex-wrap items-center gap-1.5 border-t py-1.5 ps-3.5 pe-1.5"
  >
    <span class="me-0.5 text-xs text-fd-muted-foreground">{{ t("Directives") }}</span>
    <Directives :directives="directives" class="contents" />
  </div>
</template>
