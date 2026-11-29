<script setup lang="ts">
import { computed } from "vue";
import { Plug, Unplug } from "../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { StatusDot } from "@vuesho/api-docs/ui/components/playground/log";
import { Spinner } from "@vuesho/api-docs/ui/components/spinner";
import type { ConnectionStatus } from "@vuesho/asyncapi/playground";
import EditableAddress from "./EditableAddress.vue";

/** The URL of the connection, with the values of its parameters. */
const props = defineProps<{ status: ConnectionStatus; activity?: number }>();
const t = useTranslations({ note: "playground" });
const button = computed(() =>
  props.status === "closed"
    ? { icon: Plug, label: t("Connect") }
    : props.status === "connecting"
      ? { icon: Spinner, label: t("Connecting") }
      : { icon: Unplug, label: t("Disconnect") },
);
const buttonClassName = computed(() =>
  cn(
    buttonVariants({ variant: props.status === "open" ? "secondary" : "primary" }),
    "h-10 w-34 shrink-0 gap-2 rounded-xl px-4 transition-[background-color,scale] active:scale-[0.97] motion-reduce:transition-none",
  ),
);
</script>

<template>
  <div class="flex shrink-0 items-center gap-2 px-3 pb-3 sm:px-4">
    <div
      class="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-xl border bg-fd-card ps-3.5 pe-2 text-[0.8125rem]"
    >
      <StatusDot :status="status" :activity="activity" />
      <EditableAddress :disabled="status !== 'closed'" />
    </div>
    <button type="submit" :class="buttonClassName">
      <component :is="button.icon" class="size-3.5" />
      {{ button.label }}
    </button>
  </div>
</template>
