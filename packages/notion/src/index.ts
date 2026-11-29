/**
 * Notion as a content source on the server. `createNotion()` lists the pages of a data source, and `notionPlugin()`
 * renders them with the theme of `@vuesho/notion/theme`. The site installs `@notionhq/client`.
 *
 * @module
 */
export { createNotion, type CreateNotionOptions, type NotionSourceOptions } from "./source";
export { notionPlugin, type NotionBodyProps, type NotionPluginTypes } from "./plugin";
