import type { EffectScope, InjectionKey } from "vue";
import type { UseChatHelpers } from "@ai-sdk/vue";
import type { ChatUIMessage } from "@vuesho/ai/chat";

export const AppChatKey: InjectionKey<{
  scope: EffectScope;
  chat?: UseChatHelpers<ChatUIMessage>;
}> = Symbol.for("vuesho:ai-chat");
