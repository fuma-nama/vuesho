import theme from "../../src/theme";
import NotionBody from "./NotionBody.vue";

/** The theme of `notionPlugin()` as a site receives it. */
export const entry = { plugin: "notion", module: "@vuesho/notion/theme", theme };

/** The theme of a site whose body of Notion replaces the component of the callouts. */
export const custom = { ...entry, theme: { bodies: { notion: NotionBody } } };
