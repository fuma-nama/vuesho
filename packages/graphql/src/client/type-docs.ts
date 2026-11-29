// Ported from `packages/graphql/src/type-docs.tsx` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import {
  computed,
  defineComponent,
  inject,
  provide,
  type InjectionKey,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";
import {
  isInterfaceType,
  isObjectType,
  isUnionType,
  type DirectiveNode,
  type GraphQLInterfaceType,
  type GraphQLNamedType,
  type GraphQLObjectType,
  type GraphQLUnionType,
} from "graphql";
import {
  getCustomDirectives,
  getNamedTypeKind,
  getTypeUsages,
  getUnions,
  type NamedTypeKind,
  type TypeUsages,
} from "../schema/schema";
import { useGraphQL } from "./create-page";

/** A named type and its resolved details, all read-only. */
export interface NamedTypeInfo {
  name: string;
  kind: NamedTypeKind;
  type: GraphQLNamedType;
  /** The custom directives applied to it. */
  directives: DirectiveNode[];
  relations: {
    /** The interfaces the type implements. */
    implements: readonly GraphQLInterfaceType[];
    /** The unions that include the type, for an object. */
    unions: readonly GraphQLUnionType[];
    /** The objects that implement the type, for an interface. */
    implementedBy: readonly GraphQLObjectType[];
    /** The members of the type, for a union. */
    possibleTypes: readonly GraphQLObjectType[];
    usages: TypeUsages;
  };
}

/** The props of the component that renders a named type of a page. */
export interface PageTypeProps {
  name: string;
  showTitle?: boolean;
  showDescription?: boolean;
}

const empty = [] as const;
const TypeKey: InjectionKey<Readonly<Ref<NamedTypeInfo>>> = Symbol.for("fd-graphql-type");

/** Provides the details of a named type of the schema, which `useNamedType()` reads. */
export const TypeProvider = defineComponent({
  name: "TypeProvider",
  props: {
    name: { type: String, required: true },
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    const graphql = useGraphQL();
    provide(
      TypeKey,
      computed<NamedTypeInfo>(() => {
        const { schema } = graphql.value;
        const { name } = props;
        const type = schema.getType(name);
        if (!type) throw new Error(`[Vuesho] The GraphQL schema has no type ${name}.`);

        return {
          name,
          kind: getNamedTypeKind(type),
          type,
          directives: getCustomDirectives(type.astNode),
          relations: {
            implements: isObjectType(type) || isInterfaceType(type) ? type.getInterfaces() : empty,
            unions: isObjectType(type) ? getUnions(schema, type) : empty,
            implementedBy: isInterfaceType(type) ? schema.getImplementations(type).objects : empty,
            possibleTypes: isUnionType(type) ? type.getTypes() : empty,
            usages: getTypeUsages(schema, name),
          },
        };
      }),
    );

    return () => slots.default?.();
  },
});

/** Gives the named type of the `<TypeProvider>` it is called under. */
export function useNamedType(): Readonly<Ref<NamedTypeInfo>> {
  const ctx = inject(TypeKey, null);
  if (!ctx)
    throw new Error(
      "[Vuesho] `useNamedType()` is called outside `<TypeProvider>`: call it in a component under it.",
    );

  return ctx;
}

export type { FieldRef, OperationRef, TypeUsages } from "../schema/schema";
