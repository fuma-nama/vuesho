/**
 * TypeScript for Vuesho, `@vuesho/typescript`: `autoTypeTablePlugin()` renders `<auto-type-table>` of a page, a table
 * of the properties of a type, with the generator of those tables, and `ts2jsPlugin()` shows the JavaScript of a code
 * block of TypeScript in a tab. List the ones you use in the plugins of the site.
 *
 * @module
 */
export {
  createGenerator,
  type DocEntry,
  type GeneratedDoc,
  type Generator,
  type RawTag,
} from "./generator";
export { generatorFileCache, type GeneratorCache } from "./generator/cache";
export { autoTypeTablePlugin, type AutoTypeTablePluginOptions } from "./auto-type-table/plugin";
export { ts2jsPlugin, type Ts2jsPluginOptions } from "./ts2js/plugin";
