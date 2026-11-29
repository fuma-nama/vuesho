/**
 * Sanity as a content source on the server. `createSanity()` lists the documents of a type, and `sanityPlugin()`
 * renders their Portable Text with the theme of `@vuesho/sanity/theme`. The site installs `@sanity/client`.
 *
 * @module
 */
export { createSanity, type CreateSanityOptions, type SanitySourceOptions } from "./source";
export { sanityPlugin, type SanityBodyProps, type SanityPluginTypes } from "./plugin";
