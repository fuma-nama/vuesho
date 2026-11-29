import type { AppShape, Plugin } from "vuesho/config";
import type { TransformerTwoslashOptions } from "./transformer";

/**
 * Shows the types of the TypeScript and Vue code blocks of every page in popups, with the styles of `css/twoslash.css`.
 * The plugin gives the pages `TwoslashPopups` of `@vuesho/twoslash/popups`, which renders them. Twoslash
 * loads only when a page compiles, so a server that renders no Markdown never loads it.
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
