import theme from "../../src/theme";
import SanityBody from "./SanityBody.vue";

export const entry = { plugin: "sanity", module: "@vuesho/sanity/theme", theme };

export const custom = { ...entry, theme: { bodies: { sanity: SanityBody } } };
