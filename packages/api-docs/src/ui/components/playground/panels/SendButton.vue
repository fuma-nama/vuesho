<script setup lang="ts">
import { SendHorizontal } from "../../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { Spinner } from "../../spinner";
import SendShortcut from "./SendShortcut.vue";

defineProps<{ sending: boolean; disabled?: boolean }>();
const t = useTranslations({ note: "playground" });
const className = cn(
  buttonVariants({ variant: "primary" }),
  "h-10 shrink-0 gap-2 rounded-xl px-4 transition-[background-color,scale] active:scale-[0.97] disabled:opacity-80 motion-reduce:transition-none",
);
</script>

<template>
  <button type="submit" :disabled="sending || disabled" :class="className">
    <Spinner v-if="sending" class="size-3.5" />
    <SendHorizontal v-else class="size-3.5" />
    {{ t("Send") }}
    <SendShortcut />
  </button>
</template>
