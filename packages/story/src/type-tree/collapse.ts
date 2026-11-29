import type { ObjectNode, TypeNode, UnionNode } from "./types";
import { isValid } from "./validator";

/**
 * Narrows controls to the values that are known and fixed: a union keeps the members a value matches, and a control of
 * a fixed value goes. It changes `node` in place and returns it.
 */
export function collapse(node: TypeNode, value: unknown): TypeNode {
  if (node.type === "object") {
    if (typeof value !== "object" || value === null) return node;
    const properties: ObjectNode["properties"] = [];
    for (const property of node.properties) {
      if (!(property.name in value)) {
        properties.push(property);
        continue;
      }
      property.type = collapse(property.type, value[property.name as never]);
      if (property.type.type !== "never") properties.push(property);
    }
    node.properties = properties;
    return node;
  }

  if (node.type === "intersection") return collapse(node.intersection, value);

  if (node.type === "union") {
    const types: TypeNode[] = [];
    for (const member of node.types) {
      if (isValid(member, value)) types.push(collapse(member, value));
    }
    node.types = types;
    return unwrapUnion(node);
  }

  return { type: "never" };
}

/** A union without nested unions and `never`, its one member when it has one, or `unknown` when it has `unknown`. */
export function unwrapUnion(union: UnionNode): TypeNode {
  const members = new Set<TypeNode>();
  for (let member of union.types) {
    if (member.type === "union") member = unwrapUnion(member);

    switch (member.type) {
      case "unknown":
        return member;
      case "never":
        break;
      case "union":
        for (const child of member.types) members.add(child);
        break;
      default:
        members.add(member);
    }
  }

  if (members.size === 0) return { type: "never" };
  if (members.size === 1) return members.values().next().value!;
  union.types = [...members];
  return union;
}

/** The node of the value of a property, without `undefined`, or none for a property that holds no value. */
export function getPropertyValue(node: TypeNode): TypeNode | undefined {
  if (node.type === "union") {
    node = unwrapUnion({
      ...node,
      types: node.types.filter((member) => member.type !== "undefined"),
    });
  }
  if (node.type !== "undefined" && node.type !== "never") return node;
}
