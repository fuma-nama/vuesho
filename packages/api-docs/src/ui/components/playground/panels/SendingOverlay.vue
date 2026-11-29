<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import { Spinner } from "../../spinner";

/** Covers the response while its request is sent. */
const t = useTranslations({ note: "playground" });
</script>

<template>
  <div
    class="absolute inset-0 flex items-center justify-center gap-2 bg-fd-card/70 text-sm text-fd-muted-foreground backdrop-blur-[1px] transition-opacity delay-150 duration-200 starting:opacity-0"
  >
    <Spinner class="size-3.5" />
    {{ t("Sending request...") }}
  </div>
</template>
