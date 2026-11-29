import type { Root } from "hast";
import type { PluginTheme } from "vuesho/client";

/**
 * The theme that `pythonPlugin()` brings. The body `python` of a page is `PythonBody`, and only the pages that have one
 * load it.
 */
export default {
  bodies: { python: () => import("./PythonBody.vue") },
} satisfies PluginTheme<{ bodies: { python: { tree: Root; highlighted: Record<string, Root> } } }>;
