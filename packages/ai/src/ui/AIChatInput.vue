<script setup lang="ts">
import { computed, onMounted, shallowRef, watch, type HTMLAttributes } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { ArrowUpIcon, SquareIcon } from "./icons";
import IconSwap from "./IconSwap.vue";
import { useAIChat, useChatState } from "./context";

/** the question form, its draft survives reloads */
const props = defineProps<{ class?: HTMLAttributes["class"] }>();
const StorageKey = "__ai_search_input";
const field = "col-start-1 row-start-1 px-1.5 py-1";
const { open } = useAIChat();
const { options, busy, send, inputRef } = useChatState();
const t = useTranslations({ note: "AI chat" });
const input = shallowRef("");
const text = computed(() => input.value.trim());
const formClass = computed(() =>
  cn(
    "flex items-end gap-1 rounded-lg border bg-fd-popover p-1.5 text-fd-popover-foreground shadow-lg shadow-black/5 transition-[border-color,box-shadow] duration-200 focus-within:border-fd-ring/40 focus-within:ring-4 focus-within:ring-fd-primary/5",
    props.class,
  ),
);
const textareaClass = cn(
  field,
  "resize-none bg-transparent placeholder:text-fd-muted-foreground focus-visible:outline-hidden",
);
const mirrorClass = cn(
  field,
  "invisible max-h-40 overflow-hidden whitespace-pre-wrap wrap-break-word",
);

function update(value: string) {
  input.value = value;
  try {
    localStorage.setItem(StorageKey, value);
  } catch {
    // blocked storage, the draft is not kept
  }
}

onMounted(() => {
  try {
    const draft = localStorage.getItem(StorageKey);
    if (draft) input.value = draft;
  } catch {
    // blocked storage has no drafts
  }
});

// The server runs an immediate watcher too, so it starts once mounted.
onMounted(() => {
  watch(
    [open, inputRef],
    ([open, element]) => {
      if (open && !matchMedia("(pointer: coarse)").matches) element?.focus({ preventScroll: true });
    },
    { immediate: true, flush: "post" },
  );
});

function submit() {
  if (busy.value || !text.value) return;
  send(text.value);
  update("");
}

function onMouseDown(e: MouseEvent) {
  if (e.target !== e.currentTarget) return;
  e.preventDefault();
  inputRef.value?.focus();
}

function onKeyDown(e: KeyboardEvent) {
  // keyCode 229: Safari fires `compositionend` before this keydown, `isComposing` is already false
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    (e.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
  }
}

function stop() {
  void options.value.chat.stop();
  inputRef.value?.focus();
}
</script>

<template>
  <form :class="formClass" @submit.prevent="submit" @mousedown="onMouseDown">
    <div class="grid flex-1 text-sm">
      <textarea
        :ref="(element) => (inputRef = element as HTMLTextAreaElement | null)"
        rows="1"
        :value="input"
        :aria-label="t('Message', { note: 'aria-label' })"
        :placeholder="
          options.chat.messages.value.length > 0 ? t('Ask a follow-up') : t('Ask a question')
        "
        :class="textareaClass"
        @input="update(($event.target as HTMLTextAreaElement).value)"
        @keydown="onKeyDown"
      />
      <div aria-hidden="true" :class="mirrorClass">{{ `${input}\n` }}</div>
    </div>
    <button
      :type="busy ? 'button' : 'submit'"
      :aria-label="busy ? t('Stop', { note: 'aria-label' }) : t('Send', { note: 'aria-label' })"
      :disabled="!busy && !text"
      class="flex size-7 shrink-0 items-center justify-center rounded-md bg-fd-primary text-fd-primary-foreground transition-[background-color,color,scale] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring active:scale-90 disabled:bg-fd-accent disabled:text-fd-muted-foreground motion-reduce:transition-none"
      @click="busy && stop()"
    >
      <IconSwap :swapped="busy">
        <template #from><ArrowUpIcon class="size-4" :stroke-width="2.25" /></template>
        <template #to><SquareIcon class="size-3 fill-current" /></template>
      </IconSwap>
    </button>
  </form>
</template>
