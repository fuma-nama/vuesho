// Ported from `packages/graphql/src/utils/create-page.tsx` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import {
  computed,
  defineComponent,
  Fragment,
  h,
  inject,
  markRaw,
  provide,
  toValue,
  type Component,
  type DefineComponent,
  type InjectionKey,
  type MaybeRefOrGetter,
  type PropType,
  type Ref,
  type SlotsType,
} from "vue";
import type {
  DirectiveNode,
  GraphQLDefaultInput,
  GraphQLField,
  GraphQLNamedType,
  GraphQLSchema,
  GraphQLType,
} from "graphql";
import { useSite } from "vuesho/client";
import { defineDocumentPage } from "@vuesho/api-docs";
import type { DynamicCodeblockProps } from "vuesho/ui/components/dynamic-codeblock.core";
import { createPageComponents, type PageComponents } from "@vuesho/api-docs/ui/components/defaults";
import type { SchemaUIProps } from "@vuesho/api-docs/ui/components/schema";
import {
  createCodeUsageGeneratorRegistry,
  registerDefaultCodeUsages,
  type CodeUsageGeneratorRegistry,
} from "../codegen";
import type { OperationExample } from "../examples/generate";
import type { GraphQLPageItem, GraphQLPageProps } from "../pages/builder";
import type { PlaygroundRequest, PlaygroundResult } from "@fumadocs/graphql/playground";
import { buildSchemaFromSDL } from "../schema/build";
import type { GraphQLLinks, GraphQLSchemaData, PlaygroundOptions } from "../route";
import type { NamedTypeKind, OperationKind } from "../schema/schema";
import type { PageOperationProps } from "./operation";
import type { PageTypeProps } from "./type-docs";

/** A field-like root to render: a plain type, an argument or a field. */
export interface SchemaViewRoot {
  type: GraphQLType;
  description?: string | null;
  deprecationReason?: string | null;
  default?: GraphQLDefaultInput;
  astNode?: { readonly directives?: readonly DirectiveNode[] } | null;
}

/** The props of `SchemaUI`. */
export interface SchemaViewProps {
  client: Omit<SchemaUIProps, "generated">;
  /** A field-like root, or a schema coordinate like `Query.orders`, with `()` for its arguments: `Query.orders()`. */
  root: SchemaViewRoot | string;
}

/** The components the UI renders through, so a page can replace them. */
export interface GraphQLComponents extends PageComponents {
  /** Renders a type, an argument or a field in detail. */
  SchemaUI: Component<SchemaViewProps>;
}

export interface GraphQLRuntimeOptions {
  /** Gives a named type's page URL for type links, or `undefined` for a type without its own page. */
  typeLinks?: (name: string) => string | undefined;
  /**
   * Gives an operation's page URL for operation links, like the usages on type pages, or `undefined` for an operation
   * without its own page.
   */
  operationLinks?: (kind: OperationKind, name: string) => string | undefined;
}

/** The schema and the links of the page, which `useGraphQL()` reads. */
export interface GraphQLRuntime extends GraphQLRuntimeOptions {
  schema: GraphQLSchema;
  sdl: string;
  /** The pages of the named types and of the operations of the schema, in the language of the page. */
  links: GraphQLLinks;
  /** The examples of the operations, from `examples` of `createGraphQL()`, by `${kind}:${name}`. */
  examples?: Record<string, OperationExample[]>;
}

/**
 * The props of `Layout`, the layout of the whole page: its operations and types, each rendered by the slot `item`,
 * which receives the item.
 */
export interface PageLayoutProps {
  items?: GraphQLPageItem[];
}

/** The props of `OperationLayout`, whose slots are the parts of an operation. */
export interface OperationLayoutProps {
  operation: GraphQLField<unknown, unknown>;
  kind: OperationKind;
}

/** The props of `TypeLayout`, whose slots are the parts of a named type. */
export interface TypeLayoutProps {
  type: GraphQLNamedType;
  kind: NamedTypeKind;
}

/** The props of the component of `Playground` in `components`. */
export interface GraphQLPlaygroundProps {
  kind: OperationKind;
  name: string;
  operation: GraphQLField<unknown, unknown>;
}

/**
 * The parts of the UI a page replaces, besides those of `GraphQLComponents`. A layout receives the parts it lays out as
 * named slots, and reads the render options with `useRenderContext()`.
 */
export interface GraphQLLayoutComponents {
  /** Renders one of the page's operations. */
  Operation: Component<PageOperationProps>;
  /** Renders one of the page's named types. */
  TypeDocs: Component<PageTypeProps>;
  /** Wraps the rendered items, with `PageLayoutProps`. */
  Layout?: Component<PageLayoutProps>;
  /**
   * An operation's layout, with the slots `header`, `description`, `deprecated`, `playground`, `arguments`, `returns`
   * and `example`.
   */
  OperationLayout?: Component<OperationLayoutProps>;
  /**
   * A named type's layout, with the slots `header`, `definition`, `description`, `fields`, `values`, `usages` and
   * `sdl`.
   */
  TypeLayout?: Component<TypeLayoutProps>;
  /** Replaces the operations' playground and signature bar, and receives the operation. */
  Playground?: Component<GraphQLPlaygroundProps>;
}

/** The options the UI renders with, which `useRenderContext()` reads. */
export interface GraphQLRenderOptions {
  /**
   * The code block highlighter, or a function that loads it. Defaults to `getHighlighter()` from `vuesho/client`: the
   * built-in highlighter with the site's code themes, loaded when a code block needs it.
   */
  highlighter?: DynamicCodeblockProps["highlighter"];
  /** The code sample generators for operations. Defaults to cURL, JavaScript, Python, Go, Java, C# and Rust. */
  codeUsages?: CodeUsageGeneratorRegistry;
  /**
   * The interactive playground, beside `playground` of `createGraphQL()`, which gives its endpoint. It shows on
   * operation pages when the endpoint's `url` or `fetcher` is set.
   */
  playground?: {
    /** Replaces the fetcher for queries and mutations, for example to send them through a proxy. */
    fetcher?: (request: PlaygroundRequest, ctx: RenderContext) => Promise<PlaygroundResult>;
  };
}

/** The render options of the page, which `useRenderContext()` reads. */
export interface RenderContext extends Omit<GraphQLRenderOptions, "playground"> {
  codeUsages: CodeUsageGeneratorRegistry;
  components: GraphQLComponents & Omit<GraphQLLayoutComponents, "Operation" | "TypeDocs">;
  /** The playground of the schema of the page, from `createGraphQL()`, with the options of the page. */
  playground?: PlaygroundOptions & GraphQLRenderOptions["playground"];
}

/** The options of `createGraphQLRenderer()`: the components of the page, and its render options. */
export interface CreateGraphQLRendererOptions extends GraphQLRuntimeOptions, GraphQLRenderOptions {
  components: Partial<PageComponents> & {
    SchemaUI: Component<SchemaViewProps>;
  } & GraphQLLayoutComponents;
}

const formatOutsidePageError = (name: string) =>
  `[Vuesho] \`${name}()\` is called outside a GraphQL page: call it in a component under a page that \`createGraphQLRenderer()\` created.`;

const GraphQLKey: InjectionKey<Readonly<Ref<GraphQLRuntime>>> = Symbol.for("fd-graphql");
const RenderContextKey: InjectionKey<RenderContext> = Symbol.for("fd-graphql-render");

/** Gives the runtime of the GraphQL page: the schema built from its SDL, and the links and examples of the page. */
export function useGraphQL(): Readonly<Ref<GraphQLRuntime>> {
  const ctx = inject(GraphQLKey, null);
  if (!ctx) throw new Error(formatOutsidePageError("useGraphQL"));

  return ctx;
}

/** Gives the components the UI renders its content through. */
export function useComponents(): GraphQLComponents {
  return useRenderContext().components;
}

/** Gives the render options of the page, under a page that `createGraphQLRenderer()` created. */
export function useRenderContext(): RenderContext {
  const ctx = inject(RenderContextKey, null);
  if (!ctx) throw new Error(formatOutsidePageError("useRenderContext"));

  return ctx;
}

/** Gives the URL of the page of a named type, from `typeLinks` or the pages of the site. */
export function useTypeLink(name: MaybeRefOrGetter<string>): Readonly<Ref<string | undefined>> {
  const graphql = useGraphQL();

  return computed(() => {
    const { typeLinks, links } = graphql.value;
    return typeLinks?.(toValue(name)) ?? links?.types[toValue(name)];
  });
}

/** Gives the URL of the page of an operation, from `operationLinks` or the pages of the site. */
export function useOperationLink(
  kind: MaybeRefOrGetter<OperationKind>,
  name: MaybeRefOrGetter<string>,
): Readonly<Ref<string | undefined>> {
  const graphql = useGraphQL();

  return computed(() => {
    const { operationLinks, links } = graphql.value;
    return (
      operationLinks?.(toValue(kind), toValue(name)) ??
      links?.operations[`${toValue(kind)}:${toValue(name)}`]
    );
  });
}

let defaultCodeUsages: CodeUsageGeneratorRegistry | undefined;

/**
 * Creates `<GraphQLPage />` from your own UI. It takes the props of the body of the pages of `graphqlPlugin()`, reads its
 * schema from the data route of the schema, and renders nothing until the schema has loaded. On the server, a schema
 * without a data route fails the render.
 */
export function createGraphQLRenderer({
  components,
  codeUsages = (defaultCodeUsages ??= registerDefaultCodeUsages(
    createCodeUsageGeneratorRegistry(),
  )),
  typeLinks,
  operationLinks,
  highlighter,
  ...render
}: CreateGraphQLRendererOptions): DefineComponent<GraphQLPageProps> {
  const {
    Operation,
    TypeDocs,
    Layout = DefaultLayout,
    SchemaUI,
    Markdown,
    CodeBlock,
    Heading,
    ...layouts
  } = components;
  const ctx: RenderContext = {
    ...render,
    highlighter,
    codeUsages,
    components: {
      SchemaUI,
      // This fills in the Markdown, code block and heading that the page didn't replace.
      ...createPageComponents({ highlighter, components: { Markdown, CodeBlock, Heading } }),
      Layout,
      ...layouts,
    },
  };

  return defineDocumentPage<GraphQLPageProps, GraphQLSchemaData>({
    name: "graphql",
    label: "GraphQL",
    prop: "schema",
    props: {
      /** The ID of the schema in `input`. */
      schema: { type: String, required: true },
      items: Array as PropType<GraphQLPageItem[]>,
      showTitle: Boolean,
      showDescription: Boolean,
    },
    setup(props, data) {
      const { lang, localizePath } = useSite();
      // The UI compares the types of the schema by identity, so Vue never wraps them in its proxies.
      const schema = computed(() => markRaw(buildSchemaFromSDL(data.value.sdl)));
      // A page of a source is in every language, at its path behind the prefix of the language.
      const links = computed<GraphQLLinks>(() => {
        const localize = (paths: Record<string, string>) =>
          Object.fromEntries(
            Object.entries(paths).map(([key, path]) => [key, localizePath(lang.value, path)]),
          );
        const { types, operations } = data.value.links;
        return { types: localize(types), operations: localize(operations) };
      });
      provide(
        GraphQLKey,
        computed<GraphQLRuntime>(() => ({
          typeLinks,
          operationLinks,
          schema: schema.value,
          sdl: data.value.sdl,
          links: links.value,
          examples: data.value.examples,
        })),
      );
      // The playground of the schema, which each page reads from the data of its schema, under the page's own options.
      provide(RenderContextKey, {
        ...ctx,
        get playground() {
          const { playground } = data.value;
          return playground || render.playground
            ? { ...playground, ...render.playground }
            : undefined;
        },
      });

      return () => {
        const { showTitle, showDescription } = props;
        return h(
          Layout,
          { items: props.items },
          {
            item: ({ item }: { item: GraphQLPageItem }) =>
              item.type === "operation"
                ? h(Operation, {
                    key: `${item.kind}:${item.name}`,
                    kind: item.kind,
                    name: item.name,
                    showTitle,
                    showDescription,
                  })
                : h(TypeDocs, {
                    key: `type:${item.name}`,
                    name: item.name,
                    showTitle,
                    showDescription,
                  }),
          },
        );
      };
    },
  });
}

const DefaultLayout = defineComponent({
  name: "GraphQLLayout",
  props: {
    items: Array as PropType<GraphQLPageItem[]>,
  },
  slots: Object as SlotsType<{ item: { item: GraphQLPageItem } }>,
  setup(props, { slots }) {
    return () =>
      h(
        Fragment,
        (props.items ?? []).map((item) => slots.item({ item })),
      );
  },
});
