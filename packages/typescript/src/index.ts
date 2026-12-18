/**
 * TypeScript for Vuesho, `@vuesho/typescript`: `autoTypeTablePlugin()` renders `<auto-type-table>` of a page, a table
 * of the properties of a type or the props of a component, with the generator of those tables. List it in the plugins
 * of the site. The program on the site's config and its reader of components serve a package that reads components the
 * same way, like `@vuesho/story`.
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
export { createProject, type Project } from "./generator/project";
export { loadTypeScript, type TypeScript } from "./generator/typescript";
export { readComponent, type Component, type ComponentProp } from "./generator/component";
export { autoTypeTablePlugin, type AutoTypeTablePluginOptions } from "./auto-type-table/plugin";
