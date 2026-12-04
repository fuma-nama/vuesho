import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  stepCountIs,
  streamText,
  toUIMessageStream,
  tool,
  type InferUITools,
  type LanguageModel,
  type StopCondition,
  type Tool,
  type ToolSet,
  type UIMessage,
} from "ai";
import type { AppShape, Plugin } from "vuesho/config";
import { z } from "zod";
import type { Translations } from "./.translations";
import packs from "./.translations/packs.json";
import { createAgentPages, type AgentPagesOptions } from "./pages";
import { CHAT_PATH } from "./paths";
import type { PageResult } from "./search";

/** The options of `chatPlugin()`. */
export interface ChatPluginOptions<C extends AppShape = AppShape> extends AgentPagesOptions<C> {
  /** The model that answers: an AI Gateway ID, like `"openai/gpt-5"`, or a provider's model. */
  model: LanguageModel;
  /** The model's instructions. @defaultValue an assistant of the site, which searches and reads its pages */
  instructions?: string;
  /** The site's own tools, added to the built-in `search` and `get_page`. */
  tools?: ToolSet;
  /**
   * When the model stops calling tools and answers, like `stopWhen` in `streamText()`.
   *
   * @defaultValue `stepCountIs(5)`
   */
  stopWhen?: StopCondition<ToolSet> | StopCondition<ToolSet>[];
}

// The built-in tools have the names of the tools of the MCP server.
interface BuiltInTools {
  search: Tool<{ query: string; limit: number }, PageResult[], { lang: string }>;
  get_page: Tool<{ url: string }, string>;
}

// The page a question is asked from, which the UI sends as a `data-client` part, with the language of the page.
const clientSchema = z.object({
  location: z.string(),
  title: z.string(),
  lang: z.string().optional(),
});

/**
 * A message of the chat, with the page it is asked from as a `data-client` part, and the parts of the built-in tools
 * and of `SiteTools`, the tools a site gives `chatPlugin()`, like `ChatUIMessage<typeof tools>`.
 */
export type ChatUIMessage<SiteTools extends ToolSet = {}> = UIMessage<
  never,
  { client: z.infer<typeof clientSchema> },
  InferUITools<Omit<BuiltInTools, keyof SiteTools> & SiteTools>
>;

// The types of the parts the UI sends. The other roles and parts are the server's, and a `file` part would make it
// download a URL.
const clientPartTypes = new Set(["text", "data-client", "reasoning", "step-start"]);

/** A message with a role of the chat, and parts that the UI sends or of the site's `tools`. */
function isClientMessage(message: unknown, tools: ReadonlySet<string>): boolean {
  if (typeof message !== "object" || message === null) return false;

  const { role, parts } = message as { role?: unknown; parts?: unknown };
  if ((role !== "user" && role !== "assistant") || !Array.isArray(parts)) return false;

  return parts.every((part: { type?: unknown }) => {
    const type = String(part?.type);
    return clientPartTypes.has(type) || (type.startsWith("tool-") && tools.has(type.slice(5)));
  });
}

/**
 * The AI chat: its route, `POST /_ai/chat`, which answers with the model, the tools `search` and `get_page` and the
 * tools of the site, and its theme, which docks the chat in the layouts. The page a question is asked from gives the
 * language the tools search in.
 */
export function chatPlugin<C extends AppShape = AppShape>(
  options: ChatPluginOptions<NoInfer<C>>,
): Plugin<C, { translations: keyof Translations }> {
  const { model, instructions, tools: siteTools, stopWhen = stepCountIs(5) } = options;
  const pages = createAgentPages(options);

  return {
    name: "ai:chat",
    theme: "@vuesho/ai/theme/chat",
    stylesheet: "@vuesho/ai/css/chat.css",
    translations: packs,
    configure() {
      return pages.check(this);
    },
    routes({ createApi }) {
      const builtInTools: BuiltInTools = {
        search: tool({
          description:
            "Search the docs content and return raw JSON results.\nIt will always return search results in the preferred language selected by user.",
          inputSchema: z.object({
            query: z.string(),
            limit: z.number().int().min(1).max(100).default(10),
          }),
          contextSchema: z.object({ lang: z.string() }),
          execute: ({ query, limit }, { context }) =>
            pages.search(this, query, { lang: context.lang, limit }),
        }),
        get_page: tool({
          description:
            "Get the Markdown of a docs page by its URL, as a search result or the client context gives it",
          inputSchema: z.object({ url: z.string() }),
          execute: async ({ url }) => {
            const document = await pages.read(this, url);
            if (!document) throw new Error(`page not found: ${url}`);
            return document.content;
          },
        }),
      };
      const tools: ToolSet = { ...builtInTools, ...siteTools };
      const names = new Set(Object.keys(tools));
      const system =
        instructions ??
        [
          this.site.name
            ? `You are an AI assistant for "${this.site.name}" documentation site.`
            : "You are an AI assistant for a documentation site.",
          "Use the `search` tool to retrieve relevant docs context before answering when needed.",
          'A user message may begin with [Client Context], the page they are reading. For questions about "this page", search its title.',
          "The `search` tool returns raw JSON results from documentation. Use those results to ground your answer and cite sources as markdown links using the document `url` field when available.",
          "Read a page in full with the `get_page` tool, by the `url` of a result or the `location` of the client context.",
          "If you cannot find the answer in search results, say you do not know and suggest a better search query.",
        ].join("\n");

      createApi({
        path: CHAT_PATH,
        POST: async (request) => {
          const body = (await request.json().catch(() => undefined)) as
            | { messages?: unknown }
            | undefined;
          const input = body?.messages;
          if (!Array.isArray(input)) return new Response("invalid messages", { status: 400 });

          // Each message has the roles and the parts that the UI sends, with the parts of the tools.
          for (const message of input as unknown[]) {
            if (!isClientMessage(message, names)) {
              return new Response("invalid messages", { status: 400 });
            }
          }

          const validated = await safeValidateUIMessages<ChatUIMessage>({
            messages: input,
            dataSchemas: { client: clientSchema },
            tools: tools as never,
          });
          if (!validated.success) return new Response("invalid messages", { status: 400 });
          const messages = validated.data;

          // The language of the page the last question is asked from.
          let lang: string = this.defaultLanguage;
          for (const message of messages) {
            for (const part of message.parts) {
              if (part.type !== "data-client" || part.data.lang === undefined) continue;
              if (this.languages.includes(part.data.lang)) lang = part.data.lang;
            }
          }

          const result = streamText({
            model,
            instructions: system,
            messages: await convertToModelMessages<ChatUIMessage>(messages, {
              tools,
              // A tool without `execute`, like one that a provider runs on its side, has no result in the chat, nor
              // does a tool call that a stopped answer cut off. Each would fail the next question.
              ignoreIncompleteToolCalls: true,
              convertDataPart(part) {
                if (part.type !== "data-client") return;
                return { type: "text", text: `[Client Context: ${JSON.stringify(part.data)}]` };
              },
            }),
            tools,
            toolsContext: { search: { lang } } as never,
            stopWhen,
            abortSignal: request.signal,
          });

          return createUIMessageStreamResponse({
            stream: toUIMessageStream({ stream: result.stream, tools }),
          });
        },
      });
    },
  };
}
