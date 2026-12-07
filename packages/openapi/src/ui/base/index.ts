import { Schema } from "@vuesho/api-docs/ui/components/schema";
import { createOpenAPIRenderer } from "@vuesho/openapi/client";
import { Operation } from "../operation";
import type { CreateOpenAPIPageOptions } from "..";
import Layout from "./Layout.vue";

export function createOpenAPIPageBase(
  options: CreateOpenAPIPageOptions,
): ReturnType<typeof createOpenAPIRenderer> {
  return createOpenAPIRenderer({
    ...options,
    components: { SchemaUI: Schema, Operation, Layout, ...options.components },
  });
}
