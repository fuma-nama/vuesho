// The global setup loads this with `ssrLoadModule()`, so the app renders on the server, without `window` and `document`.
import { createSSRApp } from "vue";
import { renderApps } from "@vuesho/testing/app";
import { App } from "./app";

// The app isn't a page of a site, so there is no page to hydrate with.
export const render = () => renderApps({ page: async () => ({ app: createSSRApp(App) }) });
