// The builder of `src/type-tree/builder.ts` of `@fumadocs/story`. The union branch merges the literals, as the one
// handler that Fumadocs adds to its chain does, since no entry here takes other handlers.
import { loadTypeScript } from "@vuesho/typescript";
import type { Node } from "typescript/ast";
import type { Project, Type } from "typescript/sync";
import { getPropertyValue, unwrapUnion } from "./collapse";
import type { LiteralNode, TypeNode, UnionNode } from "./types";

const NO_INTERSECTION = 1;

/**
 * A union of literals is an enum, and `true | false` is `boolean`, like an optional boolean. The node is changed in
 * place, since a recursive type refers to it.
 */
function mergeLiterals(union: UnionNode): TypeNode {
  const literals: LiteralNode[] = [];
  const others: TypeNode[] = [];
  for (const member of union.types) {
    if (member.type === "literal") literals.push(member);
    else others.push(member);
  }
  if (literals.length <= 1) return union;

  const merged: TypeNode =
    literals.length === 2 && literals.every((member) => typeof member.value === "boolean")
      ? { type: "boolean" }
      : {
          type: "enum",
          members: literals.map((member) => ({
            label: JSON.stringify(member.value),
            value: member.value,
          })),
        };
  if (others.length > 0) union.types = [merged, ...others];
  else {
    Object.assign(union, merged);
    delete (union as { types?: unknown }).types;
  }
  return union;
}

export interface TypeTreeBuilder {
  typeToNode: (type: Type, location: Node) => TypeNode;
}

/** A builder of the trees of the types of `project`, the program of TypeScript (`typescript/sync`) that holds them. */
export function createTypeTreeBuilder(project: Project): TypeTreeBuilder {
  const {
    SignatureKind,
    SymbolFlags,
    SyntaxKind,
    TypeFlags,
    TypeFormatFlags,
    isEnumDeclaration,
    isLiteralType,
    isNumericLiteral,
    isStringLiteral,
    isTypeReference,
  } = loadTypeScript();
  const { checker } = project;
  // A type is read once per flag, so a recursive type is a tree with a cycle.
  const cache = new Map<number, WeakMap<Type, TypeNode>>();

  function buildNode(type: Type, flag: number, location: Node): TypeNode {
    const cached = cache.get(flag)?.get(type);
    if (cached) return cached;
    const setCache = (value: TypeNode) => {
      let types = cache.get(flag);
      if (!types) cache.set(flag, (types = new WeakMap()));
      types.set(type, value);
    };
    const { flags } = type;

    if (flags & TypeFlags.String) return { type: "string" };
    if (flags & TypeFlags.Number) return { type: "number" };
    if (flags & TypeFlags.Boolean) return { type: "boolean" };
    if (flags & TypeFlags.BigInt) return { type: "bigint" };
    const symbol = type.getSymbol();
    if (symbol?.name === "Date") return { type: "date" };
    if (flags & TypeFlags.Undefined) return { type: "undefined" };
    if (flags & TypeFlags.Unknown) return { type: "unknown" };
    if (flags & TypeFlags.Null) return { type: "null" };
    if (
      flags & TypeFlags.Never ||
      checker.getSignaturesOfType(type, SignatureKind.Call).length > 0
    ) {
      return { type: "never" };
    }

    if (type.isUnionType()) {
      const result: TypeNode = { type: "union", types: [] };
      setCache(result);
      for (const member of type.getTypes()) result.types.push(buildNode(member, flag, location));
      Object.assign(result, unwrapUnion(result));
      return result.type === "union" ? mergeLiterals(result) : result;
    }

    if (type.isIntersectionType() && (flag & NO_INTERSECTION) === 0) {
      const result: TypeNode = {
        type: "intersection",
        members: [],
        intersection: { type: "never" },
      };
      setCache(result);
      result.intersection = buildNode(type, flag | NO_INTERSECTION, location);
      for (const member of type.getTypes()) {
        const child = buildNode(member, flag, location);
        if (child.type !== "never") result.members.push(child);
      }
      return result;
    }

    if (isLiteralType(type)) return { type: "literal", value: type.value };

    if (checker.isArrayType(type)) {
      const [element] = isTypeReference(type) ? checker.getTypeArguments(type) : [];
      const result: TypeNode = { type: "array", elementType: { type: "never" } };
      setCache(result);
      result.elementType = element ? buildNode(element, flag, location) : { type: "unknown" };
      return result;
    }

    if (checker.isTupleType(type)) {
      const elements = isTypeReference(type) ? checker.getTypeArguments(type) : [];
      if (elements.length === 0) return { type: "array", elementType: { type: "unknown" } };
      const result: TypeNode = { type: "array", elementType: { type: "never" } };
      setCache(result);
      result.elementType = unwrapUnion({
        type: "union",
        types: elements.map((element) => buildNode(element, flag, location)),
      });
      return result;
    }

    if (symbol && symbol.flags & SymbolFlags.Enum) {
      const declaration = symbol.valueDeclaration?.resolve(project);
      if (declaration && isEnumDeclaration(declaration)) {
        return {
          type: "enum",
          displayName: symbol.name,
          members: declaration.members.map((member) => {
            const name = member.name.getText();
            const { initializer } = member;
            let value: unknown = name;
            if (initializer && isStringLiteral(initializer)) value = initializer.text;
            else if (initializer && isNumericLiteral(initializer)) {
              value = Number.parseFloat(initializer.text);
            } else if (initializer?.kind === SyntaxKind.TrueKeyword) value = true;
            else if (initializer?.kind === SyntaxKind.FalseKeyword) value = false;
            return { label: name, value };
          }),
        };
      }
    }

    const properties = checker.getPropertiesOfType(type);
    if (type.isObjectType() || properties.length > 0) {
      const alias = type.getAliasSymbol();
      const result: TypeNode = {
        type: "object",
        ...(alias && type.getAliasTypeArguments().length === 0 && { displayName: alias.name }),
        properties: [],
      };
      setCache(result);
      for (const property of properties) {
        if (property.name.startsWith("#")) continue;
        const propertyType = checker.getTypeOfSymbolAtLocation(property, location);
        const child = getPropertyValue(
          buildNode(propertyType, flag, property.valueDeclaration?.resolve(project) ?? location),
        );
        if (child) {
          result.properties.push({
            name: property.name,
            type: child,
            required: (property.flags & SymbolFlags.Optional) === 0,
          });
        }
      }
      return result;
    }

    return {
      type: "never",
      displayName: checker.typeToString(
        type,
        location,
        TypeFormatFlags.UseAliasDefinedOutsideCurrentScope,
      ),
    };
  }

  return { typeToNode: (type, location) => buildNode(type, 0, location) };
}
