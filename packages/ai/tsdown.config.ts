import { packageBuild } from "../../scripts/package.ts";

export const entries = {
  chat: "src/chat.ts",
  mcp: "src/mcp.ts",
  webmcp: "src/webmcp.ts",
};
export const sources = {
  "./theme/chat": "./src/theme/chat/index.ts",
  "./theme/webmcp": "./src/theme/webmcp.ts",
  "./ui": "./src/ui/index.ts",
  "./css/*": "./src/css/*",
};

export default packageBuild({
  entries,
  sources,
});
