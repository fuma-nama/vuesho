import type { DataEngine } from "@vuesho/stf";
import {
  typeToString,
  isValid,
  type ArrayNode,
  type ObjectNode,
  type TypeNode,
} from "@vuesho/story/type-tree";
import type { FieldEntry } from "./types";

/** The type of a field, at the end of its cell like a unit. */
export const typeClassName =
  "flex shrink-0 items-center pe-1 font-mono text-xs text-fd-muted-foreground";

/** Holds the actions of a field, reserved so the types align, and an end padding when stacked. */
export const slotClassName =
  "flex w-7 shrink-0 items-center justify-center @max-sm:pe-2 @max-sm:empty:w-2";

export const inputClassName =
  "min-w-0 flex-1 bg-transparent px-3 text-fd-foreground outline-hidden placeholder:text-fd-muted-foreground/70";

export const rowButtonClassName =
  "flex h-10 w-full items-center gap-2 px-4 last:h-11 last:pb-1 text-[0.8125rem] text-fd-muted-foreground transition-colors hover:bg-fd-accent/40 hover:text-fd-accent-foreground focus-visible:bg-fd-secondary focus-visible:text-fd-accent-foreground focus-visible:outline-hidden";

/** The type a field is edited as. A union resolves to the member that matches its value. */
export function resolveNode(node: TypeNode, value: unknown): TypeNode {
  if (node.type === "intersection") return resolveNode(node.intersection, value);
  if (node.type !== "union") return node;
  return resolveNode(node.types.find((item) => isValid(item, value)) ?? node.types[0]!, value);
}

export function isNested(node: TypeNode): node is ObjectNode | ArrayNode {
  return node.type === "object" || node.type === "array";
}

/** A value without an input, which its type tells. */
export function isFixed(node: TypeNode): boolean {
  return (
    node.type === "literal" ||
    node.type === "null" ||
    node.type === "undefined" ||
    node.type === "unknown"
  );
}

/** The candidates that open in their own panel, which are the siblings of a nested field. */
export function getNestedFields(engine: DataEngine, candidates: FieldEntry[]): FieldEntry[] {
  const out: FieldEntry[] = [];
  for (const item of candidates) {
    if (isNested(resolveNode(item.node, engine.get(item.fieldName)))) out.push(item);
  }
  return out;
}

/** Objects in a union are told apart by their literal properties, like `{ kind: "a" }`. */
export function memberLabel(node: TypeNode): string {
  const object = node.type === "intersection" ? node.intersection : node;
  if (object.type === "object" && !object.displayName) {
    const literals: string[] = [];
    for (const prop of object.properties) {
      if (prop.type.type === "literal") literals.push(`${prop.name}: ${typeToString(prop.type)}`);
    }
    if (literals.length > 0) return `{ ${literals.join(", ")} }`;
  }
  return typeToString(node);
}

export function formatDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
