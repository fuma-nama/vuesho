/**
 * Reads a folder of HTML files as a content source of Vuesho on the server at runtime, for pages that a site receives
 * rather than writes, like exported decks and reports. `createLocalHtml()` lists the pages, and `localHtmlPlugin()`
 * renders each with the Markdown elements of `vuesho/components`, without its scripts and styles, and serves the other
 * files of the folder, like images.
 *
 * @module
 */
// The counterpart of `@fumadocs/local-html`.
export { createLocalHtml, localHtmlPlugin } from "./source";
