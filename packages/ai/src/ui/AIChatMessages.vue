<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import type { UIMessage } from "ai";
import { useTranslations } from "vuesho/ui/translate";
import { Conversation, Turn } from "./conversation";
import Failure from "./Failure.vue";
import Message from "./Message.vue";
import Thinking from "./Thinking.vue";
import { isPending, stagger, useChatState } from "./context";

defineProps<{ class?: HTMLAttributes["class"] }>();
const { options, busy, send, inputRef } = useChatState();
const t = useTranslations({ note: "AI chat" });
const chat = computed(() => options.value.chat);
const last = computed(() => chat.value.messages.value.at(-1));
const turns = computed(() => {
  const turns: UIMessage[][] = [];
  let current: UIMessage[] | undefined;
  for (const message of chat.value.messages.value) {
    if (message.role === "system") continue;
    if (message.role === "user" || !current) turns.push((current = [message]));
    else current.push(message);
  }
  return turns;
});
const suggestions = computed(
  () =>
    options.value.suggestions ?? [
      t("Summarize this page"),
      t("How do I get started?"),
      t("What can I customize?"),
    ],
);

function ask(question: string) {
  send(question);
  inputRef.value?.focus();
}
</script>

<template>
  <Conversation v-if="turns.length === 0" :class="$props.class">
    <div class="mt-auto flex flex-col">
      <p class="text-lg font-medium tracking-tight motion-safe:animate-fd-roll-in">
        {{ t("What do you want to know?") }}
      </p>
      <p
        class="mt-1 text-sm text-fd-muted-foreground motion-safe:animate-fd-roll-in"
        :style="stagger()"
      >
        <component :is="options.description" v-if="options.description" />
        <template v-else>{{ t("Answers come from the docs, AI can make mistakes.") }}</template>
      </p>
      <ul
        :aria-label="t('Suggestions', { note: 'aria-label' })"
        class="mt-4 flex flex-wrap gap-1.5"
      >
        <li
          v-for="question in suggestions"
          :key="question"
          class="motion-safe:animate-fd-roll-in"
          :style="stagger(100)"
        >
          <button
            type="button"
            class="flex h-7 items-center rounded-lg border px-3 text-[13px] text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
            @click="ask(question)"
          >
            {{ question }}
          </button>
        </li>
      </ul>
    </div>
  </Conversation>
  <Conversation v-else :class="$props.class">
    <Turn v-for="(turn, i) in turns" :key="turn[0]!.id">
      <Message
        v-for="message in turn"
        :key="message.id"
        :message="message"
        :live="busy && message === last"
        :last="message === last"
        @retry="chat.regenerate()"
      />
      <Thinking v-if="i === turns.length - 1 && busy && isPending(last)" />
      <Failure
        v-if="i === turns.length - 1 && chat.error.value"
        :reason="chat.error.value.message"
        @retry="chat.regenerate()"
      />
    </Turn>
  </Conversation>
</template>
