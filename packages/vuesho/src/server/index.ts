/**
 * The server of a site without Vite. `createFetchHandler()` answers its requests, which is how a plugin's test serves
 * a site.
 *
 * @module
 */
export { createFetchHandler, type HandlerOptions } from "./handler";
