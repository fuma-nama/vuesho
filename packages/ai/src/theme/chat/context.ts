import type { EffectScope, InjectionKey } from "vue";
import type { UseChatHelpers } from "@ai-sdk/vue";
import type { ChatUIMessage } from "@vuesho/ai/chat";

// The chat of an app, made on the first open in a scope of the app, so it outlives a change of layout and a navigation.
export const AppChatKey: InjectionKey<{
  scope: EffectScope;
  chat?: UseChatHelpers<ChatUIMessage>;
}> = Symbol.for("vuesho:ai-chat");
