<script setup lang="ts">
import { computed, h, inject, provide, shallowRef, type VNodeChild } from "vue";
import { useChat } from "@ai-sdk/vue";
import { DefaultChatTransport } from "ai";
import { useSite, addBasePath } from "vuesho/client";
import type { ChatUIMessage } from "@vuesho/ai/chat";
import { AIChatPanel, AIChatSearch } from "../../ui";
import { CHAT_PATH } from "../../paths";
import { ChatKey, type AIChatOptions } from "../../ui/context";
import { AppChatKey } from "./context";

const props = defineProps<{ suggestions?: string[] }>();
const slots = defineSlots<{
  /** Under the title of a new chat. */
  description?: () => VNodeChild;
  /** Renders a part other than text, after the parts of the built-in tools. */
  renderPart?: (props: { part: ChatUIMessage["parts"][number]; live: boolean }) => VNodeChild;
}>();
const { lang } = useSite();

const app = inject(AppChatKey);
if (!app) {
  throw new Error("`AIChat` renders in a site with `chatPlugin()`, whose theme holds the chat.");
}

app.chat ??= app.scope.run(() =>
  useChat<ChatUIMessage>({
    id: "search",
    throttle: 40,
    transport: new DefaultChatTransport({ api: addBasePath(CHAT_PATH) }),
  }),
);
const chat = app.chat!;

/** The search tool renders its results, and the slot `renderPart` any other part. */
function renderPart(part: ChatUIMessage["parts"][number], live: boolean): VNodeChild {
  if (part.type === "tool-search") return h(AIChatSearch, { part, live });
  return slots.renderPart?.({ part, live });
}

provide(ChatKey, {
  options: computed(() => {
    const own: AIChatOptions<ChatUIMessage> = {
      chat,
      renderPart,
      suggestions: props.suggestions,
      description: slots.description,
    };
    // The UI reads the options of any message type, as `AIChatProvider` gives them.
    return own as unknown as AIChatOptions;
  }),
  busy: computed(() => chat.status.value === "streaming" || chat.status.value === "submitted"),
  send(text) {
    void chat.sendMessage({
      role: "user",
      parts: [
        {
          type: "data-client",
          data: { location: location.href, title: document.title, lang: lang.value },
        },
        { type: "text", text },
      ],
    });
  },
  inputRef: shallowRef(null),
});
</script>

<template>
  <AIChatPanel />
</template>
