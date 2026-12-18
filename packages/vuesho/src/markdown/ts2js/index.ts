/**
 * `@fumari/oxc-wasm` is an optional peer, which only a site that imports this entry installs.
 *
 * @module
 */
import type { AppShape, Plugin } from "../../site/plugin";

export interface Ts2jsPluginOptions {
  /**
   * Converts every `ts` and `tsx` code block, even without `ts2js` in its meta, and leaves a block it can't convert, like
   * one with an `enum`, as it is. @defaultValue false
   */
  disableTrigger?: boolean;
  /** The tab open first. Defaults to the first tab. @defaultValue "ts" */
  defaultValue?: "ts" | "js";
  /** The tabs' `tab-group`, so the language a reader picks holds across the blocks and pages that share it. */
  tabGroup?: string;
}

/**
 * Shows a code block of TypeScript with `ts2js` in its meta, on every page of Markdown, as the tabs `TypeScript` and
 * `JavaScript`, the code without its types in the second.
 */
export function ts2jsPlugin<C extends AppShape>(options: Ts2jsPluginOptions = {}): Plugin<C> {
  return {
    name: "ts2js",
    async markdown() {
      const { ts2js } = await import("./render");
      return { markdownItPlugins: [[ts2js, options]] };
    },
  };
}
