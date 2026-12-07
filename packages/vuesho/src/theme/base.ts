import type { Theme } from "vuesho/client";
import Root from "./Root.vue";

/**
 * The base theme, with the root component, the not found page and the page of an error, but no layouts. The search dialog comes with the
 * theme of the search plugin.
 */
const baseTheme: Theme = {
  Root,
  NotFound: () => import("./NotFound.vue"),
  ServerError: () => import("./ServerError.vue"),
};

export default baseTheme;
