import {
  inject,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
  type VNodeChild,
} from "vue";
import type { UseChatHelpers } from "@ai-sdk/vue";
import type { UIMessage } from "ai";

/** the page a question is asked from, sent as a `data-client` part */
export interface AIChatClientData {
  location: string;
  title: string;
}

export interface AIChatOptions<Message extends UIMessage = UIMessage> {
  chat: UseChatHelpers<Message>;
  /** the message to send for a question, defaults to its text with `AIChatClientData` */
  toMessage?: (text: string) => Parameters<UseChatHelpers<Message>["sendMessage"]>[0];
  /** renders a part other than text, such as a tool call */
  renderPart?: (part: Message["parts"][number], live: boolean) => VNodeChild;
  /** under the title of a new chat */
  description?: () => VNodeChild;
  suggestions?: string[];
}

interface AIChatOpen {
  open: Readonly<Ref<boolean>>;
  setOpen: (open: boolean) => void;
}

interface ChatState {
  options: ComputedRef<AIChatOptions>;
  busy: ComputedRef<boolean>;
  send: (text: string) => void;
  inputRef: ShallowRef<HTMLTextAreaElement | null>;
}

// separate from the chat, so layouts reading `open` skip the updates of a streaming answer
export const OpenKey: InjectionKey<AIChatOpen> = Symbol.for("fd-ai-chat-open");
export const ChatKey: InjectionKey<ChatState> = Symbol.for("fd-ai-chat");

/** whether the chat is open */
export function useAIChat(): AIChatOpen {
  return inject(OpenKey)!;
}

export function useChatState(): ChatState {
  return inject(ChatKey)!;
}

export function stagger(base = 0) {
  return {
    animationDelay: `calc(${base}ms + (sibling-index() - 1) * 50ms)`,
    animationFillMode: "backwards",
  };
}

export function textOf(message: UIMessage) {
  let text = "";
  for (const part of message.parts) {
    if (part.type === "text") text += part.text;
  }
  return text;
}

/** nothing shows yet, or the model reads what a tool returned */
export function isPending(message: UIMessage | undefined) {
  const part = message?.role === "assistant" ? message.parts.at(-1) : undefined;
  if (part?.type === "text") return part.text.length === 0;
  if (part && "toolCallId" in part) return part.state.startsWith("output-");
  return true;
}
