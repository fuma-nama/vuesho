import type { Theme } from "vuesho/client";
import Root from "./Root.vue";

/**
 * The base theme, with the root component, the not found page and the page of an error, but no layouts. The search dialog comes with the
 * theme of the search plugin.
 */
const baseTheme: Theme = {
  Root,
  // The not found page and the page of an error use the home layout, which only a URL without a page, or a page that
  // failed, needs, so they load lazily.
  NotFound: () => import("./NotFound.vue"),
  ServerError: () => import("./ServerError.vue"),
};

export default baseTheme;
