<script setup lang="ts">
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";

defineProps<{ reason: string }>();
const emit = defineEmits<{ retry: [] }>();
const t = useTranslations({ note: "AI chat" });
const retryClass = cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0");
</script>

<template>
  <div
    role="alert"
    class="flex items-center gap-3 rounded-lg bg-fd-error/5 py-2 ps-3 pe-2 text-sm ring-1 ring-fd-error/15 motion-safe:animate-fd-roll-in"
  >
    <span aria-hidden="true" class="size-1.5 shrink-0 rounded-full bg-fd-error" />
    <div class="min-w-0 flex-1">
      <p>{{ t("Something went wrong.") }}</p>
      <p class="line-clamp-2 text-xs wrap-break-word text-fd-muted-foreground">{{ reason }}</p>
    </div>
    <button type="button" :class="retryClass" @click="emit('retry')">
      {{ t("Try again") }}
    </button>
  </div>
</template>
