import type { IndexValues } from "vuesho/search";
import type { AgentPageLink } from "./page-url";

export const CHAT_PATH = "/_ai/chat";
export const SEARCH_PATH = "/_ai/search";
export const WEBMCP_DATA = "/_ai/webmcp.json";
export const PAGE_LISTS_PATH = "/_ai/pages";

export interface WebMCPData {
  index: IndexValues;
  pages: AgentPageLink[];
}
