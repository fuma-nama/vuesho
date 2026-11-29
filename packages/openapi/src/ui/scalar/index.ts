import { defineAsyncComponent } from "vue";
import type { CreateOpenAPIPageOptions } from "..";

const Client = defineAsyncComponent(() => import("./client"));

/**
 * Enable Scalar for API playgrounds by wrapping your options inside.
 *
 * Requires `@scalar/api-client` and `@scalar/workspace-store` to be installed, it imports the styles automatically.
 */
export function withScalar(options: CreateOpenAPIPageOptions = {}): CreateOpenAPIPageOptions {
  return {
    ...options,
    components: { ...options.components, Playground: Client },
  };
}
