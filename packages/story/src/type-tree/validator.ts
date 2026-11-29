import type { TypeNode } from "./types";

/** Whether `value` is a value of the type of `node`. */
export function isValid(node: TypeNode, value: unknown): boolean {
  switch (node.type) {
    case "array":
      return Array.isArray(value) && value.every((item) => isValid(node.elementType, item));
    case "enum":
      return node.members.some((member) => member.value === value);
    case "intersection":
      return isValid(node.intersection, value);
    case "union":
      return node.types.some((type) => isValid(type, value));
    case "null":
      return value === null;
    case "literal":
      return node.value === value;
    case "unknown":
    case "never":
      return true;
    case "date":
      return value instanceof Date;
    case "object":
      return (
        typeof value === "object" &&
        value !== null &&
        node.properties.every((property) => {
          const own = value[property.name as never];
          return (!property.required && own === undefined) || isValid(property.type, own);
        })
      );
    default:
      return typeof value === node.type;
  }
}
