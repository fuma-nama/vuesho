// @vitest-environment jsdom
// The UI of the chat in the browser, around a chat of the AI SDK's shape, and on the server.
import { afterEach, expect, test, vi } from "vitest";
import { createApp, createSSRApp, defineComponent, h, nextTick, shallowRef } from "vue";
import { renderToString } from "vue/server-renderer";
import type { UIMessage } from "ai";
import { mount as mountApp, stubBrowser } from "@vuesho/testing/dom";
import {
  AIChatPanel,
  AIChatProvider,
  AIChatSearch,
  AIChatTrigger,
  useAIChat,
  type AIChatOptions,
} from "@vuesho/ai/ui";

stubBrowser();
afterEach(() => {
  localStorage.clear();
});

/** a chat of the shape `useChat()` of `@ai-sdk/vue` returns, which answers each question with `answer` */
function fakeChat(answer = "**Yes.**") {
  const messages = shallowRef<UIMessage[]>([]);
  const status = shallowRef<"ready" | "submitted" | "streaming" | "error">("ready");
  const error = shallowRef<Error | undefined>();
  let id = 0;
  return {
    messages,
    status,
    error,
    sendMessage: vi.fn(async (message: Omit<UIMessage, "id">) => {
      messages.value = [
        ...messages.value,
        { ...message, id: String(++id) } as UIMessage,
        { id: String(++id), role: "assistant", parts: [{ type: "text", text: answer }] },
      ];
    }),
    stop: vi.fn(async () => {}),
    regenerate: vi.fn(async () => {}),
  };
}

function mount(
  options: Omit<AIChatOptions, "chat"> & { chat: ReturnType<typeof fakeChat> },
  slots = {},
) {
  let open: ReturnType<typeof useAIChat> | undefined;
  const Probe = defineComponent(() => {
    open = useAIChat();
    return () => null;
  });
  const app = createApp(() =>
    h(AIChatProvider, options as never, {
      default: () => [h(Probe), h(AIChatTrigger), h(AIChatPanel)],
      ...slots,
    }),
  );
  const { container } = mountApp(app);
  return { container, open: () => open! };
}

const button = (container: Element, text: string) =>
  [...container.querySelectorAll("button")].find((each) => each.textContent?.trim() === text);

test("a suggestion asks with the page as client data, and the answer renders as Markdown", async () => {
  const chat = fakeChat();
  const { container } = mount({ chat });
  expect(container.textContent).toContain("What do you want to know?");
  expect(container.textContent).toContain("Answers come from the docs, AI can make mistakes.");

  button(container, "Summarize this page")!.click();
  expect(chat.sendMessage).toHaveBeenCalledWith({
    role: "user",
    parts: [
      { type: "data-client", data: { location: location.href, title: document.title } },
      { type: "text", text: "Summarize this page" },
    ],
  });
  await nextTick();
  await vi.waitFor(() =>
    expect(container.querySelector(".prose strong")?.textContent).toBe("Yes."),
  );
  // the title is the first question, and a new chat clears the messages
  expect(container.querySelector("p.truncate")?.textContent?.trim()).toBe("Summarize this page");
  const reset = container.querySelector('button[aria-label="New chat"]') as HTMLButtonElement;
  reset.click();
  expect(chat.stop).toHaveBeenCalled();
  expect(chat.messages.value).toEqual([]);
});

test("the input sends on Enter, but not on Shift + Enter or while composing, and keeps its draft", async () => {
  const chat = fakeChat();
  const { container } = mount({ chat, suggestions: ["Only this"] });
  expect(button(container, "Only this")).toBeDefined();
  const textarea = container.querySelector("textarea")!;
  textarea.value = "How do I deploy?";
  textarea.dispatchEvent(new Event("input"));
  expect(localStorage.getItem("__ai_search_input")).toBe("How do I deploy?");

  const press = (init: KeyboardEventInit) =>
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ...init }));
  press({ isComposing: true });
  // Safari ends the composition before this keydown, which only its keyCode tells
  press({ keyCode: 229 });
  press({ shiftKey: true });
  expect(chat.sendMessage).not.toHaveBeenCalled();
  press({});
  expect(chat.sendMessage).toHaveBeenCalledExactlyOnceWith({
    role: "user",
    parts: [
      { type: "data-client", data: { location: location.href, title: document.title } },
      { type: "text", text: "How do I deploy?" },
    ],
  });
  await nextTick();
  expect(textarea.value).toBe("");
  expect(localStorage.getItem("__ai_search_input")).toBe("");
  expect(textarea.placeholder).toBe("Ask a follow-up");
});

// `Ctrl + /` and Escape are in `hydration.test.ts`, in the docs layout.
test("the trigger toggles the chat", async () => {
  const { container, open } = mount({ chat: fakeChat() });
  expect(open().open.value).toBe(false);
  button(container, "Ask AI")!.click();
  expect(open().open.value).toBe(true);
  await nextTick();
  expect(button(container, "Ask AI")!.getAttribute("aria-expanded")).toBe("true");
  button(container, "Ask AI")!.click();
  expect(open().open.value).toBe(false);
  await nextTick();
  expect(button(container, "Ask AI")!.getAttribute("aria-expanded")).toBe("false");
});

test("the slots render the description and the parts of tools", async () => {
  const described = mount({ chat: fakeChat() }, { description: () => "Answers come from Acme." });
  expect(described.container.textContent).toContain("Answers come from Acme.");
  expect(described.container.textContent).not.toContain("AI can make mistakes.");

  const chat = fakeChat();
  chat.messages.value = [
    { id: "1", role: "user", parts: [{ type: "text", text: "Find install" }] },
    {
      id: "2",
      role: "assistant",
      parts: [
        {
          type: "tool-search",
          toolCallId: "a",
          state: "output-available",
          input: { query: "install" },
          output: [{ doc: { url: "/install", title: "Install" } }],
        } as never,
        { type: "text", text: "Read the page." },
      ],
    },
  ];
  const { container } = mount(
    { chat },
    {
      renderPart: ({ part, live }: { part: { type: string }; live: boolean }) =>
        part.type === "tool-search" && h(AIChatSearch, { part: part as never, live }),
    },
  );
  await nextTick();
  expect(container.textContent).toContain("Searched");
  expect(container.textContent).toContain("“install”");
  expect(container.textContent).toContain("1 result");
});

test("the panel renders on the server without the browser", async () => {
  const chat = fakeChat();
  const app = createSSRApp(() =>
    h(AIChatProvider, { chat } as never, { default: () => h(AIChatPanel) }),
  );
  const html = await renderToString(app);
  expect(html).toContain("What do you want to know?");
  expect(html).toContain('role="log"');
});
