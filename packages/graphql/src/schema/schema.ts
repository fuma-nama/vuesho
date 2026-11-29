// Copied from `packages/graphql/src/utils/schema.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import {
  getNamedType,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isIntrospectionType,
  isObjectType,
  isScalarType,
  isSpecifiedScalarType,
  isUnionType,
  type DirectiveNode,
  type GraphQLNamedType,
  type GraphQLObjectType,
  type GraphQLSchema,
  type GraphQLType,
  type GraphQLUnionType,
} from "graphql";

export type OperationKind = "query" | "mutation" | "subscription";
export type NamedTypeKind = "object" | "interface" | "union" | "enum" | "input" | "scalar";

export const OperationKinds: OperationKind[] = ["query", "mutation", "subscription"];

export function getNamedTypeKind(type: GraphQLNamedType): NamedTypeKind {
  if (isObjectType(type)) return "object";
  if (isInterfaceType(type)) return "interface";
  if (isUnionType(type)) return "union";
  if (isEnumType(type)) return "enum";
  if (isInputObjectType(type)) return "input";
  return "scalar";
}

/**
 * The named types that have docs of their own, without the types of introspection, the built-in scalars, and the
 * root operation types, whose fields are documented as operations instead.
 */
export function getDocumentedTypes(schema: GraphQLSchema): GraphQLNamedType[] {
  const roots = new Set<GraphQLNamedType | null | undefined>(
    OperationKinds.map((kind) => schema.getRootType(kind)),
  );
  const out: GraphQLNamedType[] = [];

  for (const type of Object.values(schema.getTypeMap())) {
    if (isIntrospectionType(type)) continue;
    if (isScalarType(type) && isSpecifiedScalarType(type)) continue;
    if (roots.has(type)) continue;

    out.push(type);
  }

  return out;
}

const BuiltinDirectives = new Set(["deprecated", "specifiedBy", "include", "skip", "oneOf"]);

/**
 * The custom directives applied to an element of a schema, like access scopes, without the built-in directives.
 */
export function getCustomDirectives(
  astNode: { readonly directives?: readonly DirectiveNode[] } | null | undefined,
): DirectiveNode[] {
  if (!astNode?.directives) return [];

  return astNode.directives.filter((directive) => !BuiltinDirectives.has(directive.name.value));
}

export interface OperationRef {
  kind: OperationKind;
  name: string;
}

export interface FieldRef {
  /** The name of the type that declares `field`. */
  parent: string;
  field: string;
}

export interface TypeUsages {
  /** The operations whose return type is this named type, unwrapped from lists and non-null types. */
  returnedBy: OperationRef[];
  /** The fields of objects, interfaces and input objects that have this named type. */
  memberOf: FieldRef[];
  /** The operations with an argument of this named type. */
  inputFor: OperationRef[];
  /** The arguments of fields of other types than the root types that have this named type. */
  argumentOf: FieldRef[];
}

/** The unions that include an object type, in the order of the schema. */
export function getUnions(schema: GraphQLSchema, type: GraphQLObjectType): GraphQLUnionType[] {
  return getIndex(schema).unions.get(type.name) ?? [];
}

/**
 * Where a named type is used across the schema, for the backlinks of type pages, in a stable order. The types of
 * introspection and the root operation types are left out.
 */
export function getTypeUsages(schema: GraphQLSchema, typeName: string): TypeUsages {
  return (
    getIndex(schema).usages.get(typeName) ?? {
      returnedBy: [],
      memberOf: [],
      inputFor: [],
      argumentOf: [],
    }
  );
}

interface SchemaIndex {
  /** By the name of the type used. */
  usages: Map<string, TypeUsages>;
  /** By the name of the object in the union. */
  unions: Map<string, GraphQLUnionType[]>;
}

const indexes = new WeakMap<GraphQLSchema, SchemaIndex>();

/** The usages and unions of every type, built in one pass per schema. */
function getIndex(schema: GraphQLSchema): SchemaIndex {
  const cached = indexes.get(schema);
  if (cached) return cached;

  const usages = new Map<string, TypeUsages>();
  const unions = new Map<string, GraphQLUnionType[]>();
  function usagesOf(type: GraphQLType): TypeUsages {
    const { name } = getNamedType(type);
    let item = usages.get(name);
    if (!item) {
      item = { returnedBy: [], memberOf: [], inputFor: [], argumentOf: [] };
      usages.set(name, item);
    }
    return item;
  }

  // A field is listed once when several of its arguments use the type, since they are visited in a row.
  const rootNames = new Set<string>();
  for (const kind of OperationKinds) {
    const root = schema.getRootType(kind);
    if (!root) continue;
    rootNames.add(root.name);

    for (const field of Object.values(root.getFields())) {
      usagesOf(field.type).returnedBy.push({ kind, name: field.name });
      for (const arg of field.args) {
        const list = usagesOf(arg.type).inputFor;
        const last = list.at(-1);
        if (last?.kind !== kind || last.name !== field.name) list.push({ kind, name: field.name });
      }
    }
  }

  for (const type of Object.values(schema.getTypeMap())) {
    if (isIntrospectionType(type) || rootNames.has(type.name)) continue;

    if (isObjectType(type) || isInterfaceType(type)) {
      for (const field of Object.values(type.getFields())) {
        usagesOf(field.type).memberOf.push({ parent: type.name, field: field.name });
        for (const arg of field.args) {
          const list = usagesOf(arg.type).argumentOf;
          const last = list.at(-1);
          if (last?.parent !== type.name || last.field !== field.name)
            list.push({ parent: type.name, field: field.name });
        }
      }
    } else if (isInputObjectType(type)) {
      for (const field of Object.values(type.getFields())) {
        usagesOf(field.type).memberOf.push({ parent: type.name, field: field.name });
      }
    } else if (isUnionType(type)) {
      for (const member of type.getTypes()) {
        const list = unions.get(member.name);
        if (list) list.push(type);
        else unions.set(member.name, [type]);
      }
    }
  }

  for (const item of usages.values()) {
    item.returnedBy.sort(compareOperationRefs);
    item.inputFor.sort(compareOperationRefs);
    item.memberOf.sort(compareFieldRefs);
    item.argumentOf.sort(compareFieldRefs);
  }

  const index: SchemaIndex = { usages, unions };
  indexes.set(schema, index);
  return index;
}

function compareOperationRefs(a: OperationRef, b: OperationRef): number {
  if (a.kind !== b.kind) return OperationKinds.indexOf(a.kind) - OperationKinds.indexOf(b.kind);
  return a.name.localeCompare(b.name);
}

function compareFieldRefs(a: FieldRef, b: FieldRef): number {
  if (a.parent !== b.parent) return a.parent.localeCompare(b.parent);
  return a.field.localeCompare(b.field);
}
