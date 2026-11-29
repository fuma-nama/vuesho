// A port of `src/ui` of `@fumadocs/asyncapi`.
import { Schema } from "@vuesho/api-docs/ui/components/schema";
import {
  createAsyncAPIRenderer,
  type CreateAsyncAPIRendererOptions,
} from "@vuesho/asyncapi/client";
import Layout from "./Layout.vue";
import { Operation } from "./operation";

export type { AsyncAPIPageProps } from "@vuesho/asyncapi";
export {
  createCodeUsageGeneratorRegistry,
  registerDefaultCodeUsages,
  type CodeUsageData,
  type CodeUsageGeneratorRegistry,
} from "@vuesho/asyncapi/client";

export interface CreateAsyncAPIPageOptions extends Omit<
  CreateAsyncAPIRendererOptions,
  "components"
> {
  /**
   * Replaces parts of the UI, like the ones copied with the CLI of Vuesho.
   */
  components?: Partial<CreateAsyncAPIRendererOptions["components"]>;
}

/**
 * Creates `<AsyncAPIPage />`, the body of the pages of `asyncapiPlugin()`, with your options. The theme of the site
 * names it with `bodies: { asyncapi: () => import("./asyncapi-page").then((mod) => mod.AsyncAPIPage) }`.
 */
export function createAsyncAPIPage(
  options: CreateAsyncAPIPageOptions = {},
): ReturnType<typeof createAsyncAPIRenderer> {
  return createAsyncAPIRenderer({
    ...options,
    components: { SchemaUI: Schema, Operation, Layout, ...options.components },
  });
}
