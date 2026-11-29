import type { GenerateSchemaUIOptions } from "@vuesho/api-docs/json-schema";
import type { SchemaUIProps } from "./client";

export { SchemaUI, type SchemaUIProps } from "./client";
export { default as Schema } from "./Schema.vue";

export interface SchemaUIOptions extends Omit<GenerateSchemaUIOptions, "translations"> {
  client: Omit<SchemaUIProps, "generated">;
}
