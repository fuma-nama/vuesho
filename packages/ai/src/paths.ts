import type { IndexValues } from "vuesho/search";
import type { AgentPageLink } from "./page-url";

// The paths of the routes of the AI plugins, which their themes request.

// The chat, which answers the messages it is posted.
export const CHAT_PATH = "/_ai/chat";
// The path of the index routes that `search_docs` of WebMCP searches, apart from those of the site's search.
export const SEARCH_PATH = "/_ai/search";
// What the tools of WebMCP read: how the browser searches the index routes, and the pages agents read, each with the
// path of its Markdown, which `read_page` resolves a URL with.
export const WEBMCP_DATA = "/_ai/webmcp.json";

export interface WebMCPData {
  index: IndexValues;
  pages: AgentPageLink[];
}
