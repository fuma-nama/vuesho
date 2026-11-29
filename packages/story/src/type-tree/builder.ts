// The builder of `src/type-tree/builder.ts` of `@fumadocs/story`, on the JS API of TypeScript 6 in place of the API of
// TypeScript 7 (`typescript/sync`), since Vue's tools run on the former. The union branch merges the literals, as the
// one handler that Fumadocs adds to its chain does, since no entry here takes other handlers.
import type * as TS from "typescript";
import { getPropertyValue, unwrapUnion } from "./collapse";
import type { LiteralNode, TypeNode, UnionNode } from "./types";

/** The TypeScript a program runs on, and its checker. */
export interface TypeChecker {
  ts: typeof TS;
  checker: TS.TypeChecker;
}

/** An intersection is read once as the type it makes, with this flag, then member by member. */
const NO_INTERSECTION = 1;

/** TypeScript names a private member of a class (`#name`) with its escaped name (`__#1@#name`). */
const isPrivateName = (name: string) => name.startsWith("#") || name.startsWith("__#");

function getLiteralValue(
  { ts, checker }: TypeChecker,
  type: TS.Type,
): string | number | boolean | bigint {
  if (type.flags & ts.TypeFlags.BooleanLiteral) return checker.typeToString(type) === "true";
  if (type.flags & ts.TypeFlags.BigIntLiteral) {
    const { negative, base10Value } = (type as TS.BigIntLiteralType).value;
    return BigInt(`${negative ? "-" : ""}${base10Value}`);
  }
  return (type as TS.LiteralType).value as string | number;
}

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
  /** The node of `type`, with `location` as the place its properties are read at. */
  typeToNode: (type: TS.Type, location: TS.Node) => TypeNode;
}

export function createTypeTreeBuilder(program: TypeChecker): TypeTreeBuilder {
  const { ts, checker } = program;
  // A type is read once per flag, so a recursive type is a tree with a cycle.
  const cache = new Map<number, WeakMap<TS.Type, TypeNode>>();

  function buildNode(type: TS.Type, flag: number, location: TS.Node): TypeNode {
    const cached = cache.get(flag)?.get(type);
    if (cached) return cached;
    const setCache = (value: TypeNode) => {
      let types = cache.get(flag);
      if (!types) cache.set(flag, (types = new WeakMap()));
      types.set(type, value);
    };
    const { flags } = type;

    if (flags & ts.TypeFlags.String) return { type: "string" };
    if (flags & ts.TypeFlags.Number) return { type: "number" };
    if (flags & ts.TypeFlags.Boolean) return { type: "boolean" };
    if (flags & ts.TypeFlags.BigInt) return { type: "bigint" };
    const symbol = type.getSymbol();
    if (symbol?.name === "Date") return { type: "date" };
    if (flags & ts.TypeFlags.Undefined) return { type: "undefined" };
    if (flags & ts.TypeFlags.Unknown) return { type: "unknown" };
    if (flags & ts.TypeFlags.Null) return { type: "null" };
    if (
      flags & ts.TypeFlags.Never ||
      checker.getSignaturesOfType(type, ts.SignatureKind.Call).length > 0
    ) {
      return { type: "never" };
    }

    if (type.isUnion()) {
      const result: TypeNode = { type: "union", types: [] };
      setCache(result);
      for (const member of type.types) result.types.push(buildNode(member, flag, location));
      Object.assign(result, unwrapUnion(result));
      return result.type === "union" ? mergeLiterals(result) : result;
    }

    if (type.isIntersection() && (flag & NO_INTERSECTION) === 0) {
      const result: TypeNode = {
        type: "intersection",
        members: [],
        intersection: { type: "never" },
      };
      setCache(result);
      result.intersection = buildNode(type, flag | NO_INTERSECTION, location);
      for (const member of type.types) {
        const child = buildNode(member, flag, location);
        if (child.type !== "never") result.members.push(child);
      }
      return result;
    }

    const literal =
      ts.TypeFlags.StringLiteral |
      ts.TypeFlags.NumberLiteral |
      ts.TypeFlags.BigIntLiteral |
      ts.TypeFlags.BooleanLiteral;
    if (flags & literal) return { type: "literal", value: getLiteralValue(program, type) };

    if (checker.isArrayType(type)) {
      const [element] = checker.getTypeArguments(type as TS.TypeReference);
      const result: TypeNode = { type: "array", elementType: { type: "never" } };
      setCache(result);
      result.elementType = element ? buildNode(element, flag, location) : { type: "unknown" };
      return result;
    }

    if (checker.isTupleType(type)) {
      // A tuple is a list of the union of its elements.
      const elements = checker.getTypeArguments(type as TS.TypeReference);
      if (elements.length === 0) return { type: "array", elementType: { type: "unknown" } };
      const result: TypeNode = { type: "array", elementType: { type: "never" } };
      setCache(result);
      result.elementType = unwrapUnion({
        type: "union",
        types: elements.map((element) => buildNode(element, flag, location)),
      });
      return result;
    }

    if (symbol && symbol.flags & ts.SymbolFlags.Enum) {
      const declaration = symbol.valueDeclaration;
      if (declaration && ts.isEnumDeclaration(declaration)) {
        return {
          type: "enum",
          displayName: symbol.name,
          members: declaration.members.map((member) => {
            const name = member.name.getText();
            const { initializer } = member;
            let value: unknown = name;
            if (initializer && ts.isStringLiteral(initializer)) value = initializer.text;
            else if (initializer && ts.isNumericLiteral(initializer)) {
              value = Number.parseFloat(initializer.text);
            } else if (initializer?.kind === ts.SyntaxKind.TrueKeyword) value = true;
            else if (initializer?.kind === ts.SyntaxKind.FalseKeyword) value = false;
            return { label: name, value };
          }),
        };
      }
    }

    const properties = checker.getPropertiesOfType(type);
    if (flags & ts.TypeFlags.Object || properties.length > 0) {
      const alias = type.aliasSymbol;
      const result: TypeNode = {
        type: "object",
        ...(alias && !type.aliasTypeArguments?.length && { displayName: alias.name }),
        properties: [],
      };
      setCache(result);
      for (const property of properties) {
        if (isPrivateName(property.name)) continue;
        const propertyType = checker.getTypeOfSymbolAtLocation(property, location);
        const child = getPropertyValue(
          buildNode(propertyType, flag, property.valueDeclaration ?? location),
        );
        if (child) {
          result.properties.push({
            name: property.name,
            type: child,
            required: (property.flags & ts.SymbolFlags.Optional) === 0,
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
        ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope,
      ),
    };
  }

  return { typeToNode: (type, location) => buildNode(type, 0, location) };
}
