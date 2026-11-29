/**
 * Runs a Mintlify site on Vuesho: `createMintlify()` reads its `docs.json`, and gives the plugin that applies it and the
 * languages of the site. The command `vuesho-mintlify convert` turns its MDX pages into the Markdown of Vuesho, once.
 *
 * @module
 */
export { createMintlify, type CreateMintlifyOptions, type MintlifyPluginOptions } from "./plugin";
