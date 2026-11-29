<script setup lang="ts">
import { computed, type FunctionalComponent } from "vue";
import type { UIMessage } from "ai";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { RefreshCwIcon } from "./icons";
import Action from "./Action.vue";
import CopyAction from "./CopyAction.vue";
import { Markdown } from "./markdown";
import { textOf, useChatState } from "./context";

// A component of its own, so a settled message skips re-rendering while an answer streams.
const props = defineProps<{ message: UIMessage; live: boolean; last: boolean }>();
const emit = defineEmits<{ retry: [] }>();
const { options } = useChatState();
const t = useTranslations({ note: "AI chat" });
const text = computed(() => textOf(props.message));
const small = "size-6 [&_svg]:size-3.5";
const actionsClass = computed(() =>
  cn(
    "-ms-1.25 -mt-1 flex items-center motion-safe:animate-fd-fade-in",
    !props.last &&
      "opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100",
  ),
);

const Part: FunctionalComponent<{ part: UIMessage["parts"][number]; live: boolean }> = (part) =>
  options.value.renderPart?.(part.part, part.live);
</script>

<template>
  <div v-if="message.role === 'user'" class="flex justify-end motion-safe:animate-fd-roll-in">
    <p
      class="max-w-[85%] rounded-xl bg-fd-secondary px-3 py-1.5 text-sm whitespace-pre-wrap wrap-break-word text-fd-secondary-foreground"
    >
      {{ text }}
    </p>
  </div>
  <div v-else class="group/message flex flex-col gap-3 empty:hidden">
    <template v-for="(part, i) in message.parts" :key="i">
      <Part v-if="part.type !== 'text'" :part="part" :live="live" />
      <Markdown
        v-else-if="part.text"
        :text="part.text"
        :live="live && part.state === 'streaming'"
      />
    </template>
    <div v-if="!live && text" :class="actionsClass">
      <CopyAction :text="text" :class="small" />
      <Action v-if="last" :label="t('Retry')" :class="small" @click="emit('retry')">
        <RefreshCwIcon />
      </Action>
    </div>
  </div>
</template>
