<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import Spinner from "./Spinner.vue";

/** shown a beat late, so quick answers never flash it */
const t = useTranslations({ note: "AI chat" });
</script>

<template>
  <div
    role="status"
    class="flex items-center gap-2 text-sm text-fd-muted-foreground motion-safe:animate-fd-fade-in"
    :style="{ animationDelay: '150ms', animationFillMode: 'backwards' }"
  >
    <Spinner />
    <span class="motion-safe:animate-pulse">{{ t("Thinking") }}</span>
  </div>
</template>
