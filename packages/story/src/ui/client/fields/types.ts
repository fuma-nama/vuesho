import type { FieldKey } from "@vuesho/stf";
import type { TypeNode } from "@vuesho/story/type-tree";

/** A nested field to open in its own panel. */
export interface FieldEntry {
  fieldName: FieldKey;
  name: string;
  /** Unresolved, so its unions resolve to the members selected in the parent panel. */
  node: TypeNode;
  /** The nested fields of its parent, itself included. */
  siblings?: FieldEntry[];
  /** How it is removed from its parent: unset when optional, removed when an item. */
  removal?: "unset" | "remove";
}

/** Opens a nested field. `siblings` are the fields of its parent. */
export type NavigateFn = (entry: FieldEntry, siblings: FieldEntry[]) => void;
