// A port of `src/ui` of `fumadocs-openapi`.
import type { createOpenAPIRenderer, CreateOpenAPIRendererOptions } from "@vuesho/openapi/client";
import { createOpenAPIPageBase } from "./base";

export type { OpenAPIPageProps } from "@vuesho/openapi";

export interface CreateOpenAPIPageOptions extends Omit<CreateOpenAPIRendererOptions, "components"> {
  /**
   * Replaces parts of the UI, like the ones copied with the CLI of Vuesho.
   */
  components?: Partial<CreateOpenAPIRendererOptions["components"]>;
}

/**
 * Creates `<OpenAPIPage />`, the body of the pages of `openapiPlugin()`, with your options. The theme of the site names
 * it with `bodies: { openapi: () => import("./api-page").then((mod) => mod.OpenAPIPage) }`.
 */
export function createOpenAPIPage(
  options: CreateOpenAPIPageOptions = {},
): ReturnType<typeof createOpenAPIRenderer> {
  return createOpenAPIPageBase(options);
}
