<script setup lang="ts" generic="Message extends UIMessage">
import { computed, onBeforeUnmount, onMounted, provide, shallowRef, type VNodeChild } from "vue";
import type { UIMessage } from "ai";
import { ChatKey, OpenKey, type AIChatClientData, type AIChatOptions } from "./context";

/**
 * The chat state, `Ctrl + /` opens it and `Escape` closes it.
 */
const props = defineProps<Omit<AIChatOptions<Message>, "renderPart" | "description">>();
const slots = defineSlots<{
  default?: () => VNodeChild;
  /** under the title of a new chat */
  description?: () => VNodeChild;
  /** renders a part other than text, such as a tool call */
  renderPart?: (props: { part: Message["parts"][number]; live: boolean }) => VNodeChild;
}>();
const open = shallowRef(false);
const options = computed(() => {
  const own: AIChatOptions<Message> = {
    chat: props.chat,
    toMessage: props.toMessage,
    suggestions: props.suggestions,
    description: slots.description,
    renderPart: slots.renderPart && ((part, live) => slots.renderPart!({ part, live })),
  };
  return own as unknown as AIChatOptions;
});

function onKeyDown(e: KeyboardEvent) {
  if (e.key === "Escape" && open.value) {
    open.value = false;
    e.preventDefault();
  } else if (e.key === "/" && (e.metaKey || e.ctrlKey) && !open.value) {
    open.value = true;
    e.preventDefault();
  }
}

onMounted(() => window.addEventListener("keydown", onKeyDown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeyDown));

provide(OpenKey, { open, setOpen: (value) => void (open.value = value) });
provide(ChatKey, {
  options,
  busy: computed(() => {
    const status = props.chat.status.value;
    return status === "streaming" || status === "submitted";
  }),
  send(text) {
    const { chat, toMessage } = options.value;
    void chat.sendMessage(
      toMessage?.(text) ?? {
        role: "user",
        parts: [
          {
            type: "data-client",
            data: {
              location: location.href,
              title: document.title,
            } satisfies AIChatClientData,
          },
          { type: "text", text },
        ],
      },
    );
  },
  inputRef: shallowRef(null),
});
</script>

<template>
  <slot />
</template>
