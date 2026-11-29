import type { TypeNode } from "./types";

/** The type of a node as TypeScript writes it, or its name, like the name of a type alias. */
export function typeToString(node: TypeNode): string {
  if (node.displayName) return node.displayName;

  switch (node.type) {
    case "array":
      return `Array<${typeToString(node.elementType)}>`;
    case "literal":
      return typeof node.value === "string" ? `"${node.value}"` : String(node.value);
    case "enum":
      return node.members.map((member) => member.label).join(" | ");
    case "union":
      return node.types.map((type) => typeToString(type)).join(" | ");
    case "intersection":
      return node.members.map((type) => typeToString(type)).join(" & ");
    default:
      return node.type;
  }
}
