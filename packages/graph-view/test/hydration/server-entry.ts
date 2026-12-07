import { createContentApp, renderApps } from "@vuesho/testing/app";
import { content, entry } from "./entry";

export const render = () => renderApps({ graph: () => createContentApp(entry, content) });
