<script setup lang="ts">
import { computed, type PropType } from "vue";
import { Radio, Square } from "../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import { Spinner } from "@vuesho/api-docs/ui/components/spinner";
import { SendButton, SendShortcut } from "@vuesho/api-docs/ui/components/playground/panels";
import { StatusDot } from "@vuesho/api-docs/ui/components/playground/log";
import { useOperation, useRenderContext } from "@vuesho/graphql/client";
import type { Playground } from "@vuesho/graphql/playground";

/** The endpoint and how the operation is sent, locked while subscribed. */
const props = defineProps({
  playground: { type: Object as PropType<Playground>, required: true },
});
const t = useTranslations({ note: "graphql playground" });
const operation = useOperation();
const { allowUrlEdit = true, fetcher } = useRenderContext().playground ?? {};
const { url, status, isSending, log } = props.playground;
const isSubscription = computed(() => operation.value.kind === "subscription");
const transport = computed(() =>
  !isSubscription.value ? "POST" : /^wss?:/i.test(url.value) ? "WS" : "SSE",
);
const active = computed(() => status.value !== "closed");
const subscribeClassName = computed(() =>
  cn(
    buttonVariants({ variant: active.value ? "secondary" : "primary" }),
    "h-10 shrink-0 rounded-xl border px-4 transition-[background-color,scale] active:scale-[0.97] disabled:opacity-80 motion-reduce:transition-none",
    !active.value && "border-transparent",
  ),
);
const subscribeLabelClassName = computed(() => cn(active.value && "invisible"));
const stopLabelClassName = computed(() => cn(!active.value && "invisible"));

function onInput(event: Event) {
  props.playground.changeUrl((event.target as HTMLInputElement).value);
}
</script>

<template>
  <div class="flex shrink-0 items-center gap-2 px-3 pb-3 sm:px-4">
    <div
      class="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-xl border bg-fd-card ps-1 pe-2 text-[0.8125rem] transition-colors has-focus-visible:border-fd-ring"
    >
      <Badge
        :color="isSubscription ? 'orange' : 'blue'"
        class="shrink-0 rounded-lg bg-current/10 px-2 py-1 text-xs"
      >
        {{ transport }}
      </Badge>
      <StatusDot v-if="isSubscription" :status="status" :activity="log.at(-1)?.id" class="ms-1" />
      <input
        v-if="allowUrlEdit"
        :value="url"
        :disabled="active"
        :placeholder="t('GraphQL endpoint')"
        :aria-label="t('GraphQL endpoint')"
        autocomplete="off"
        spellcheck="false"
        class="h-full min-w-0 flex-1 bg-transparent px-1.5 font-mono text-fd-foreground outline-hidden placeholder:text-fd-muted-foreground/70"
        @input="onInput"
      />
      <span v-else class="min-w-0 flex-1 truncate px-1.5 font-mono">{{ url }}</span>
    </div>
    <button
      v-if="isSubscription"
      type="submit"
      :disabled="!active && !url"
      :class="subscribeClassName"
    >
      <!-- Both states take space, so the button keeps its width. -->
      <span class="grid *:flex *:items-center *:justify-center *:gap-2 *:[grid-area:1/1]">
        <span :class="subscribeLabelClassName"
          ><Radio class="size-3.5" />{{ t("Subscribe") }}<SendShortcut
        /></span>
        <span :class="stopLabelClassName"
          ><Spinner v-if="status === 'connecting'" class="size-3.5" /><Square
            v-else
            class="size-3 fill-current" />{{ t("Stop") }}<SendShortcut
        /></span>
      </span>
    </button>
    <SendButton v-else :sending="isSending" :disabled="!url && !fetcher" />
  </div>
</template>
