import type { TypeNode } from "./types";

/** The value a control starts from: the first member of an enum or a union, and the required properties of an object. */
export function getDefaultValue(node: TypeNode): unknown {
  switch (node.type) {
    case "object": {
      // An optional property is left to the default of the component.
      const out: Record<string, unknown> = {};
      for (const property of node.properties) {
        if (property.required) out[property.name] = getDefaultValue(property.type);
      }
      return out;
    }
    case "array":
      return [];
    case "null":
      return null;
    case "undefined":
      return undefined;
    case "string":
      return "";
    case "bigint":
      return 0n;
    case "number":
      return 0;
    case "boolean":
      return false;
    case "enum":
      return node.members[0]?.value ?? "";
    case "literal":
      return node.value;
    case "union":
      return node.types.length > 0 ? getDefaultValue(node.types[0]!) : undefined;
    case "intersection":
      return getDefaultValue(node.intersection);
    case "date":
      return new Date(Date.now());
    case "unknown":
      return undefined;
  }
}
