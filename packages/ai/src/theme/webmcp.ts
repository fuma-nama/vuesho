import { defineComponent, onBeforeUnmount, onMounted } from "vue";
import { useRouter, useSite, addBasePath, type PluginTheme } from "vuesho/client";
import { createIndexSearch } from "vuesho/theme";
import { findPageByUrl } from "../page-url";
import { SEARCH_PATH, WEBMCP_DATA, type WebMCPData } from "../paths";

/** A tool, as WebMCP defines it: https://webmachinelearning.github.io/webmcp/ */
interface ModelContextTool<Input> {
  name: string;
  description: string;
  inputSchema?: object;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: Input) => Promise<unknown>;
}

interface ModelContext {
  registerTool: <Input>(
    tool: ModelContextTool<Input>,
    options?: { signal?: AbortSignal },
  ) => Promise<void>;
}

const urlInputSchema = {
  type: "object",
  properties: { url: { type: "string", description: "the URL of the page" } },
  required: ["url"],
};

/** What the tools read, requested when an agent calls one, so a reader's page loads nothing for them. */
async function fetchToolData(): Promise<WebMCPData> {
  const response = await fetch(addBasePath(WEBMCP_DATA));
  if (!response.ok) throw new Error(`The data of the tools failed to load: ${response.status}`);

  return response.json() as Promise<WebMCPData>;
}

const WebMCPTools = defineComponent({
  name: "WebMCPTools",
  setup() {
    const router = useRouter();
    const { lang } = useSite();
    const controller = new AbortController();
    // The engine is the module the server builds the index with, which the build of the theme writes beside it, so the
    // site's Vite finds FlexSearch in it to pre-bundle. The search stays registered while the reader goes to another
    // language, so it searches the index routes of the language of the page.
    const getSearch = createIndexSearch({ path: SEARCH_PATH, client: () => import("../search") });

    onMounted(() => {
      const context = (document as Document & { modelContext?: ModelContext }).modelContext;
      if (!context) return;

      const tools: ModelContextTool<never>[] = [
        {
          name: "search_docs",
          description: "Search the docs, returns the matching pages with their URLs",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
          annotations: { readOnlyHint: true },
          execute: async ({ query }: { query: string }) => {
            // The language of the page when the agent calls the tool.
            const language = lang.value;
            const { index } = await fetchToolData();
            const search = await getSearch(index, language);
            return search(query, {});
          },
        },
        {
          name: "read_page",
          description: "Read a docs page as Markdown by its URL",
          inputSchema: urlInputSchema,
          annotations: { readOnlyHint: true },
          // The Markdown of the page a URL names, among the pages agents read, as `get_page` of the MCP server reads
          // it.
          execute: async ({ url }: { url: string }) => {
            const { pages } = await fetchToolData();
            const page = findPageByUrl(url, addBasePath("/"), pages);
            const markdown = page && (await fetch(addBasePath(page.markdownUrl)));
            if (markdown?.ok) return markdown.text();
            throw new Error(`page not found: ${url}`);
          },
        },
        {
          name: "open_page",
          description: "Navigate to a docs page by its URL",
          inputSchema: urlInputSchema,
          async execute({ url }: { url: string }) {
            await router.push(url);
            return `opened ${url}`;
          },
        },
      ];

      for (const tool of tools) {
        context.registerTool(tool, { signal: controller.signal }).catch((error: unknown) => {
          // Unmounting aborts the registrations that are still pending.
          if (error !== controller.signal.reason) console.error(error);
        });
      }
    });
    onBeforeUnmount(() => controller.abort());

    return () => null;
  },
});

/** The theme of `webmcpPlugin()`, which registers the tools on every page. */
export default {
  slots: { "layout-bottom": WebMCPTools },
} satisfies PluginTheme;
