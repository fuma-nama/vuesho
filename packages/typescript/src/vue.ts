/**
 * The checker of Vue components on the config of the site, which `<auto-type-table>` reads the props of a `.vue` file
 * with, for a package that reads components the same way, like `@vuesho/story`.
 *
 * @module
 */
export { createVueProject, type VueProject } from "./generator/vue";
