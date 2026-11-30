import type { Theme } from "vuesho/client";
import baseTheme from "./base";
import DocsLayout from "./layouts/Docs";

/**
 * The default theme. It extends the base theme with the docs layout for content pages and the home layout for pages
 * with `layout: home`. A theme that uses another layout should extend the base theme too, so its site carries no code
 * of the docs layout.
 */
const defaultTheme: Theme = {
  extends: baseTheme,
  layouts: { default: DocsLayout, home: () => import("./layouts/Home.vue") },
};

export default defaultTheme;
