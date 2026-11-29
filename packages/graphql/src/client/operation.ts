// Ported from `packages/graphql/src/operation.tsx` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import {
  computed,
  defineComponent,
  inject,
  provide,
  shallowRef,
  type InjectionKey,
  type PropType,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";
import type { DirectiveNode, GraphQLField } from "graphql";
import { idToTitle } from "@vuesho/api-docs";
import { generateOperationExample, type OperationExample } from "../examples/generate";
import { getCustomDirectives, type OperationKind } from "../schema/schema";
import { useGraphQL } from "./create-page";

/** An operation and its resolved details, all read-only. */
export interface OperationInfo {
  kind: OperationKind;
  name: string;
  /** The title of the operation, like `Create Order` for `createOrder`. */
  title: string;
  field: GraphQLField<unknown, unknown>;
  /** The custom directives applied to it. */
  directives: DirectiveNode[];
  /**
   * The examples from `examples` of `createGraphQL()`, or else a generated one, and none when the operation can't be
   * sampled.
   */
  examples: OperationExample[];
  /** The index of the selected example, which the example card and the playground share. */
  selected: number;
  select: (index: number) => void;
}

/** The props of the component that renders an operation of a page. */
export interface PageOperationProps {
  kind: OperationKind;
  name: string;
  showTitle?: boolean;
  showDescription?: boolean;
}

const OperationKey: InjectionKey<Readonly<Ref<OperationInfo>>> = Symbol.for("fd-graphql-operation");

const empty: OperationExample[] = [];

/**
 * Provides the details of an operation of the schema, which `useOperation()` reads, with the selected example that the
 * components under it share.
 */
export const OperationProvider = defineComponent({
  name: "OperationProvider",
  props: {
    kind: { type: String as PropType<OperationKind>, required: true },
    name: { type: String, required: true },
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    const graphql = useGraphQL();
    const selected = shallowRef(0);
    const select = (index: number) => {
      selected.value = index;
    };
    const base = computed(() => {
      const { schema, examples: all } = graphql.value;
      const { kind, name } = props;
      const field = schema.getRootType(kind)?.getFields()[name];
      if (!field) throw new Error(`[Vuesho] The GraphQL schema has no operation ${kind} ${name}.`);

      let examples = all?.[`${kind}:${name}`];
      if (!examples?.length) {
        const generated = generateOperationExample(schema, { kind, name });
        examples = generated ? [generated] : empty;
      }

      return {
        kind,
        name,
        title: idToTitle(name),
        field,
        directives: getCustomDirectives(field.astNode),
        examples,
      };
    });
    provide(
      OperationKey,
      computed(() => ({ ...base.value, selected: selected.value, select })),
    );

    return () => slots.default?.();
  },
});

/** Gives the operation of the `<OperationProvider>` it is called under. */
export function useOperation(): Readonly<Ref<OperationInfo>> {
  const ctx = inject(OperationKey, null);
  if (!ctx)
    throw new Error(
      "[Vuesho] `useOperation()` is called outside `<OperationProvider>`: call it in a component under it.",
    );

  return ctx;
}
