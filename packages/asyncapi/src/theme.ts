import type { PluginTheme } from "vuesho/client";
import type { AsyncAPIPluginTypes } from "@vuesho/asyncapi";

/** The theme that `asyncapiPlugin()` brings. Only the pages with an AsyncAPI body load `AsyncAPIPage`. */
export default {
  bodies: {
    asyncapi: () => import("./ui/press").then((mod) => mod.AsyncAPIPage),
  },
} satisfies PluginTheme<AsyncAPIPluginTypes>;
