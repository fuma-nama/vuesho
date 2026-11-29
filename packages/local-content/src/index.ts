/**
 * Reads the files of a folder as a content source of Vuesho on the server at runtime. It lists the folder, reads the
 * meta files, keeps the parse of each file while the file is unchanged, serves the files the source allows, like
 * images, and in development reloads the page when the folder changes. `@vuesho/obsidian` is built on it, and serves
 * the folders of its vaults with `serveFolders()`.
 *
 * @module
 */
// The counterpart of `@fumadocs/local-content`.
export {
  createLocalContent,
  localContentPlugin,
  serveFolders,
  type LocalContent,
  type LocalSourceOptions,
} from "./content";
export { parseMeta } from "./meta";
