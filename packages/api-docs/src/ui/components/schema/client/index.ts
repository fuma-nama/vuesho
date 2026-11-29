import type { SchemaUIGeneratedData } from "@vuesho/api-docs/json-schema";

export { default as SchemaUI } from "./SchemaUI.vue";

/** `selector` and `actions` are also slots of the same name, for content other than text. */
export interface SchemaUIProps {
  /** The anchor ID of the root schema, which links to a property are resolved against. */
  rootId: string;
  name: string;
  required?: boolean;
  as?: "property" | "body";
  /** Selects the variant of the root schema, like its media type, above the breadcrumbs. */
  selector?: string;
  /** The actions of the root schema, like copying its type definitions. */
  actions?: string;

  generated: SchemaUIGeneratedData;
}
