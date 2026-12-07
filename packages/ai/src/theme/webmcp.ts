import { defineComponent, onBeforeUnmount, onMounted } from "vue";
import { useRouter, useSite, addBasePath, type PluginTheme } from "vuesho/client";
import { createIndexSearch } from "vuesho/theme";
import { findPageByUrl } from "../page-url";
import { PAGE_LISTS_PATH, SEARCH_PATH, WEBMCP_DATA, type WebMCPData } from "../paths";

/** A tool, as WebMCP defines it: https://webmachinelearning.github.io/webmcp/ */
interface ModelContextTool<Input> {
  name: string;
  title?: string;
  description: string;
  inputSchema?: object;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: Input, options: { signal: AbortSignal }) => Promise<unknown>;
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
async function fetchToolData(signal: AbortSignal): Promise<WebMCPData> {
  const response = await fetch(addBasePath(WEBMCP_DATA), { signal });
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
          title: "Search Docs",
          description: "Search the docs, returns the matching pages with their URLs",
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
          annotations: { readOnlyHint: true },
          execute: async ({ query }: { query: string }, { signal }) => {
            // The language of the page when the agent calls the tool.
            const language = lang.value;
            const { index } = await fetchToolData(signal);
            const search = await getSearch(index, language);
            return search(query, {});
          },
        },
        {
          name: "list_pages",
          title: "List Pages",
          description:
            "List the docs pages, with their URLs and descriptions, read them with read_page",
          annotations: { readOnlyHint: true },
          // The pages of the language of the page, as `list_pages` of the MCP server lists them.
          execute: async (_, { signal }) => {
            const response = await fetch(addBasePath(`${PAGE_LISTS_PATH}/${lang.value}.md`), {
              signal,
            });
            if (!response.ok) {
              throw new Error(`The list of the pages failed to load: ${response.status}`);
            }

            return response.text();
          },
        },
        {
          name: "read_page",
          title: "Read Page",
          description: "Read a docs page as Markdown by its URL",
          inputSchema: urlInputSchema,
          annotations: { readOnlyHint: true },
          // The Markdown of the page a URL names, among the pages agents read, as `get_page` of the MCP server reads
          // it.
          execute: async ({ url }: { url: string }, { signal }) => {
            const { pages } = await fetchToolData(signal);
            const base = addBasePath("/");
            const page = findPageByUrl(url, base, pages);
            if (!page) throw new Error(`page not found: ${url}`);

            const markdown = await fetch(addBasePath(page.markdownUrl), { signal });
            if (!markdown.ok) throw new Error(`page not found: ${url}`);

            return markdown.text();
          },
        },
        {
          name: "open_page",
          title: "Open Page",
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
