<script setup lang="ts">
import { computed } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { SquarePenIcon, XIcon } from "./icons";
import Action from "./Action.vue";
import { textOf, useAIChat, useChatState } from "./context";

const { setOpen } = useAIChat();
const { options, inputRef } = useChatState();
const t = useTranslations({ note: "AI chat" });
const first = computed(() =>
  options.value.chat.messages.value.find((message) => message.role === "user"),
);
const title = computed(() => (first.value ? textOf(first.value) : t("Ask AI")));

function reset() {
  const { chat } = options.value;
  void chat.stop();
  chat.messages.value = [];
  inputRef.value?.focus();
}
</script>

<template>
  <div class="flex h-12 shrink-0 items-center gap-0.5 ps-3 pe-1.5">
    <p
      :key="title"
      class="flex-1 truncate text-sm text-fd-muted-foreground motion-safe:animate-fd-roll-in"
    >
      {{ title }}
    </p>
    <Action
      v-if="first"
      :label="t('New chat')"
      class="motion-safe:animate-fd-popover-in"
      @click="reset"
    >
      <SquarePenIcon />
    </Action>
    <Action :label="t('Close')" @click="setOpen(false)">
      <XIcon />
    </Action>
  </div>
</template>
