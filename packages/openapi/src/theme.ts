import type { PluginTheme } from "vuesho/client";
import type { OpenAPIPluginTypes } from "@vuesho/openapi";

/** The theme that `openapiPlugin()` brings. Only the pages with an OpenAPI body load `OpenAPIPage`. */
export default {
  bodies: {
    openapi: () => import("./ui/press").then((mod) => mod.OpenAPIPage),
  },
} satisfies PluginTheme<OpenAPIPluginTypes>;
