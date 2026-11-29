import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import type { FieldKey } from "@vuesho/stf";

/** A nested field to open in its own panel. */
export interface FieldEntry {
  fieldName: FieldKey;
  name: string;
  /** Unresolved, so its unions resolve to the members selected in the parent panel. */
  schema: JsonSchema;
  /** The nested fields of its parent, itself included. */
  siblings?: FieldEntry[];
  /** How it is removed from its parent: unset when optional, or removed when an item or an added property. */
  removal?: "unset" | "remove";
}

/** Opens a nested field. `siblings` are the fields of its parent. */
export type NavigateFn = (entry: FieldEntry, siblings: FieldEntry[]) => void;
