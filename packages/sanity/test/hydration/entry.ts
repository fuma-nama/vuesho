import theme from "../../src/theme";
import SanityBody from "./SanityBody.vue";

/** The theme of `sanityPlugin()` as a site receives it. */
export const entry = { plugin: "sanity", module: "@vuesho/sanity/theme", theme };

/** The theme of a site whose body of Sanity replaces the component of the callouts. */
export const custom = { ...entry, theme: { bodies: { sanity: SanityBody } } };
