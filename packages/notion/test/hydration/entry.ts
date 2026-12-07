import theme from "../../src/theme";
import NotionBody from "./NotionBody.vue";

export const entry = { plugin: "notion", module: "@vuesho/notion/theme", theme };

export const custom = { ...entry, theme: { bodies: { notion: NotionBody } } };
