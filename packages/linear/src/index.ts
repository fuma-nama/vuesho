/**
 * Linear documents as a content source on the server. `createLinear()` lists the documents of a workspace, and
 * `linearPlugin()` renders their Markdown with the theme of `@vuesho/linear/theme`. The site installs `@linear/sdk`.
 *
 * @module
 */
// The counterpart of `@fumadocs/linear`.
export { createLinear, type CreateLinearOptions, type LinearSourceOptions } from "./source";
export { linearPlugin, type LinearBodyProps, type LinearPluginTypes } from "./plugin";
