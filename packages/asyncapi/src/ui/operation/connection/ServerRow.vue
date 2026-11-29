<script setup lang="ts">
import { useTranslations } from "vuesho/ui/translate";
import { ServerSelect } from "../../components/server-select";

defineProps<{ url: string }>();
const t = useTranslations({ note: "channel address" });
</script>

<template>
  <div class="flex h-9 items-center gap-1 border-t ps-3.5 pe-1.5 text-[0.8125rem]">
    <span class="shrink-0 text-xs text-fd-muted-foreground">{{ t("Server") }}</span>
    <ServerSelect :label="url" class="font-mono" />
  </div>
</template>
