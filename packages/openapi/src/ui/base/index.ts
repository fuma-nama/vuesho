import { Schema } from "@vuesho/api-docs/ui/components/schema";
import { createOpenAPIRenderer } from "@vuesho/openapi/client";
import { Operation } from "../operation";
import type { CreateOpenAPIPageOptions } from "..";
import Layout from "./Layout.vue";

/** Creates `<OpenAPIPage />` with the components of the UI, which `components` replaces. */
export function createOpenAPIPageBase(
  options: CreateOpenAPIPageOptions,
): ReturnType<typeof createOpenAPIRenderer> {
  return createOpenAPIRenderer({
    ...options,
    components: { SchemaUI: Schema, Operation, Layout, ...options.components },
  });
}
