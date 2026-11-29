/**
 * Reads an Obsidian vault as a content source of Vuesho on the server at runtime. `createObsidian()` lists its notes,
 * whose Markdown has the syntax of Obsidian with names that resolve across the vault, and `obsidianPlugin()` brings the
 * theme of their body and serves the media of the vault.
 *
 * @module
 */
// The counterpart of `fumadocs-obsidian`.
export {
  createObsidian,
  obsidianPlugin,
  type CreateObsidianOptions,
  type ObsidianPluginTypes,
} from "./source";
