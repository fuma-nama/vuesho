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

// An entry per feature, since each imports optional peers, which a site without the feature doesn't install: `chat`
// imports `ai` and `zod`, and `mcp` imports `@modelcontextprotocol/server` and `zod`.
export default packageBuild({
  entries,
  sources,
  classes: ["{ui,theme}/**/*"],
});
