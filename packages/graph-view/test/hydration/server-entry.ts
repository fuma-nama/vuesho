// The global setup loads this with `ssrLoadModule()`. The page of the graph renders with the `.vue` files compiled for
// the server, which has no value of the graph's data route.
import { createContentApp, renderApps } from "@vuesho/testing/app";
import { content, entry } from "./entry";

export const render = () => renderApps({ graph: () => createContentApp(entry, content) });
