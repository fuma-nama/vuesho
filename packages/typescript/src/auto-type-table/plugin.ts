import type { AppShape, Plugin } from "vuesho/config";
import { createGenerator, type GenerateOptions, type Generator } from "../generator";

export interface AutoTypeTablePluginOptions extends GenerateOptions {
  /** The table generator, which your server code can share. @defaultValue createGenerator() */
  generator?: Generator;
}

/**
 * Renders `<auto-type-table>` of every page of Markdown as `TypeTable` of the components of the pages: the table of
 * the properties of a type, from the export `name` of the file at `path`, or from `type`.
 */
export function autoTypeTablePlugin<C extends AppShape>(
  options: AutoTypeTablePluginOptions = {},
): Plugin<C> {
  return {
    name: "typescript:auto-type-table",
    async markdown() {
      const { autoTypeTable } = await import("./render");
      const { generator = createGenerator(), ...rest } = options;
      return { markdownItPlugins: [[autoTypeTable, { ...rest, generator }]] };
    },
  };
}
