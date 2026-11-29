import { expectTypeOf, test } from "vitest";
import { tool, type InferUIMessageChunk } from "ai";
import { z } from "zod";
import type { PluginTheme } from "vuesho/client";
import { createSite } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { chatPlugin, type ChatUIMessage } from "@vuesho/ai/chat";
import { mcpPlugin } from "@vuesho/ai/mcp";
import { webmcpPlugin } from "@vuesho/ai/webmcp";
import chatTheme, { AIChat } from "@vuesho/ai/theme/chat";
import webmcpTheme from "@vuesho/ai/theme/webmcp";
import { useAIChat } from "@vuesho/ai/ui";

// the types a site reads

test("the plugins join a site, with `this` of `tools` the context of the site", () => {
  const i18n = defineI18n({ languages: ["en", "ja"], defaultLanguage: "en" });
  const site = createSite({ files: [] }, { i18n })
    .plugins(
      chatPlugin({ model: "openai/gpt-5" }),
      mcpPlugin({
        tools() {
          expectTypeOf(this.getPages).toBeFunction();
        },
      }),
      webmcpPlugin(),
    )
    .config({
      ui: {
        translations: { ja: { "Ask AI(AI chat)": "AI に聞く" } },
      },
    });
  void site;
  void (chatTheme satisfies PluginTheme);
  void (webmcpTheme satisfies PluginTheme);
  expectTypeOf(AIChat).toBeObject();
  createSite({ files: [] }, { i18n })
    .plugins(chatPlugin({ model: "openai/gpt-5" }))
    // @ts-expect-error: a key the chat doesn't have
    .config({ ui: { translations: { ja: { "Ask A.I.(AI chat)": "" } } } });
});

test("the messages of the chat carry the client data and the parts of the built-in tools", () => {
  type Part = ChatUIMessage["parts"][number];
  expectTypeOf<Extract<Part, { type: "data-client" }>["data"]>().toExtend<{
    location: string;
    title: string;
    lang?: string;
  }>();
  expectTypeOf<Extract<Part, { type: "tool-search" }>>().not.toBeNever();
  expectTypeOf<Extract<Part, { type: "tool-get_page" }>>().not.toBeNever();
  expectTypeOf<InferUIMessageChunk<ChatUIMessage>>().not.toBeNever();
  expectTypeOf<ReturnType<typeof useAIChat>["setOpen"]>().toEqualTypeOf<(open: boolean) => void>();
});

test("`ChatUIMessage` of the site's tools types their parts too", () => {
  const tools = {
    provideLinks: tool({ inputSchema: z.object({ links: z.array(z.string()) }) }),
  };
  type Part = ChatUIMessage<typeof tools>["parts"][number];
  function renderPart({ part }: { part: Part }) {
    if (part.type !== "tool-provideLinks" || part.state === "input-streaming") return;
    expectTypeOf(part.input).toEqualTypeOf<{ links: string[] } | undefined>();
  }
  void renderPart;
  expectTypeOf<Extract<Part, { type: "tool-search" }>>().not.toBeNever();
  expectTypeOf<
    Extract<ChatUIMessage["parts"][number], { type: "tool-provideLinks" }>
  >().toBeNever();
});
