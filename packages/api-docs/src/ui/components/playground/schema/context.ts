import { inject, type Component, type InjectionKey, type Ref } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";

export interface SchemaScope {
  /**
   * Shows the fields marked `writeOnly`.
   */
  writeOnly: boolean;

  /**
   * Shows the fields marked `readOnly`.
   */
  readOnly: boolean;
}

export interface SchemaContextType {
  writeOnly: Readonly<Ref<boolean>>;
  readOnly: Readonly<Ref<boolean>>;
  docRoot: Readonly<Ref<Exclude<JsonSchema, boolean>>>;
  /** Renders the descriptions of fields. */
  Markdown: Readonly<Ref<Component<{ md: string }> | undefined>>;
}

export const SchemaKey: InjectionKey<SchemaContextType> = Symbol.for("fd-playground-schema");

export function useSchemaContext(): SchemaContextType {
  return inject(SchemaKey)!;
}
