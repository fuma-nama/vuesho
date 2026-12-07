import type { AppShape, Plugin } from "vuesho/config";
import type { TransformerTwoslashOptions } from "./transformer";

/**
 * Shows the types of the TypeScript and Vue code blocks of every page in popups. Twoslash loads only when a page
 * compiles.
 */
export function twoslashPlugin<C extends AppShape>(
  options: TransformerTwoslashOptions = {},
): Plugin<C> {
  return {
    name: "twoslash",
    stylesheet: "@vuesho/twoslash/css/twoslash.css",
    components: { TwoslashPopups: "@vuesho/twoslash/popups" },
    async markdown() {
      const { transformerTwoslash } = await import("./transformer");
      return { highlight: { transformers: [transformerTwoslash(options)] } };
    },
  };
}
