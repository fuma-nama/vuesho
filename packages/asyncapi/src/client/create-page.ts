// Ported from `packages/asyncapi/src/utils/create-page.tsx` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import Slugger from "github-slugger";
import {
  computed,
  defineComponent,
  Fragment,
  h,
  inject,
  provide,
  type Component,
  type DefineComponent,
  type InjectionKey,
  type PropType,
  type Ref,
  type SlotsType,
} from "vue";
import { defineDocumentPage } from "@vuesho/api-docs";
import {
  dereferenceBundledDocument,
  type DereferencedDocument,
  type JsonSchema,
} from "@vuesho/api-docs/json-schema";
import { createPageComponents, type PageComponents } from "@vuesho/api-docs/ui/components/defaults";
import type { SchemaUIOptions } from "@vuesho/api-docs/ui/components/schema";
import type { DynamicCodeblockProps } from "vuesho/ui/components/dynamic-codeblock.core";
import type { CodeUsageGeneratorRegistry } from "../codegen";
import type { AsyncAPIDocumentData } from "../route";
import { getOperation, getOperationDisplayName, getServers } from "../document/schema";
import type { AsyncAPIPageProps, OperationItem } from "../pages/builder";
import type { PlaygroundTransport } from "../playground/types";
import type { AsyncAPIObject, Awaitable, OperationObject } from "../types";
import type { PageOperationProps } from "./operation";
import { ServerProvider } from "./use-server";

/** The components the UI renders through, so a page can replace them. */
export interface AsyncAPIComponents extends PageComponents {
  /** Renders JSON schema definitions for message payloads and headers. */
  SchemaUI: Component<SchemaUIOptions>;
}

export interface AsyncAPIRuntimeOptions {
  /**
   * The prefix for storage keys, which keeps the state of several AsyncAPI instances apart.
   *
   * @defaultValue `vuesho-asyncapi-`
   */
  storageKeyPrefix?: string;
}

/**
 * The document and the options of the page, which `useAsyncAPI()` reads.
 */
export interface AsyncAPIRuntime extends AsyncAPIRuntimeOptions {
  doc: DereferencedDocument<AsyncAPIObject>;
  storageKeyPrefix: string;
}

export interface GenerateTypeScriptDefinitionsContext {
  /** The name of the root type, like `PlanetCreatedPayload`. */
  name: string;
  /** Includes the properties marked `readOnly`, which readers receive. */
  readOnly: boolean;
  /** Includes the properties marked `writeOnly`, which readers send. */
  writeOnly: boolean;
  /** The bundled document. */
  document: AsyncAPIObject;
}

/**
 * The props of `Layout`, the layout of the whole page: its operations, each rendered by the slot `operation`, which
 * receives the item.
 */
export interface PageLayoutProps {
  operations?: OperationItem[];
}

/** The props of `OperationLayout`, whose slots are the parts of an operation. */
export interface OperationLayoutProps {
  operation: OperationObject;
  action: "send" | "receive";
}

/**
 * The options the UI renders with, which `useRenderContext()` reads.
 */
export interface AsyncAPIRenderOptions {
  /**
   * The code block highlighter, or a function that loads it. Defaults to `getHighlighter()` from `vuesho/client`: the
   * built-in highlighter with the site's code themes, loaded when a code block needs it.
   */
  highlighter?: DynamicCodeblockProps["highlighter"];
  /** The interactive channel playground. */
  playground?: {
    /**
     * Tries the channels in a playground, from the connection bar of operations.
     *
     * @defaultValue true
     */
    enabled?: boolean;
    /** The transports that connect to the servers of a protocol, besides the built-in one of `ws` and `wss`. */
    transports?: Record<string, PlaygroundTransport>;
  };
  /**
   * The UI that describes JSON schemas.
   */
  schemaUI?: {
    /**
     * Shows examples under the generated content of JSON schemas.
     *
     * @defaultValue false
     */
    showExample?: boolean;
  };
  /** The code sample generators for every operation. Defaults to JavaScript and Python. */
  codeUsages?: CodeUsageGeneratorRegistry;
  /**
   * Generates TypeScript definitions for message payloads and headers, which readers can copy. `false` turns them off.
   */
  generateTypeScriptDefinitions?:
    | ((
        schema: JsonSchema,
        ctx: GenerateTypeScriptDefinitionsContext,
      ) => Awaitable<string | undefined>)
    | false;
}

interface AsyncAPILayoutComponents {
  /** Renders one of the page's operations. */
  Operation: Component<PageOperationProps>;
  /** Wraps the rendered operations, with `PageLayoutProps`. */
  Layout?: Component<PageLayoutProps>;
  /**
   * An operation's layout, with the slots `header`, `connection`, `description`, `usage`, `auth-schemes`, `parameters`,
   * `messages`, `reply` and `bindings`.
   */
  OperationLayout?: Component<OperationLayoutProps>;
}

/**
 * The render options of the page, which `useRenderContext()` reads.
 */
export interface RenderContext extends AsyncAPIRenderOptions {
  components: AsyncAPIComponents & Omit<AsyncAPILayoutComponents, "Operation">;
}

export interface CreateAsyncAPIRendererOptions
  extends AsyncAPIRuntimeOptions, AsyncAPIRenderOptions {
  components: Partial<PageComponents> & {
    SchemaUI: Component<SchemaUIOptions>;
  } & AsyncAPILayoutComponents;
}

const formatOutsidePageError = (name: string) =>
  `[Vuesho] \`${name}()\` is called outside an AsyncAPI page: call it in a component under a page that \`createAsyncAPIRenderer()\` created.`;

const AsyncAPIKey: InjectionKey<Readonly<Ref<AsyncAPIRuntime>>> = Symbol.for("fd-asyncapi");
const RenderContextKey: InjectionKey<RenderContext> = Symbol.for("fd-asyncapi-render");

/**
 * Gives the runtime of the API page: the document and its options.
 */
export function useAsyncAPI(): Readonly<Ref<AsyncAPIRuntime>> {
  const ctx = inject(AsyncAPIKey, null);
  if (!ctx) throw new Error(formatOutsidePageError("useAsyncAPI"));

  return ctx;
}

/** Gives the components the UI renders its content through. */
export function useComponents(): AsyncAPIComponents {
  return useRenderContext().components;
}

/**
 * Gives the render options of the page, under a page that `createAsyncAPIRenderer()` created.
 */
export function useRenderContext(): RenderContext {
  const ctx = inject(RenderContextKey, null);
  if (!ctx) throw new Error(formatOutsidePageError("useRenderContext"));

  return ctx;
}

/** The generator of TypeScript definitions loads when a definition is first generated. */
const defaultTypeScriptDefinitions: NonNullable<
  AsyncAPIRenderOptions["generateTypeScriptDefinitions"]
> = (schema, ctx) =>
  import("@vuesho/api-docs/json-schema/typescript").then((mod) =>
    mod.generateTypeScriptDefinitions(schema, ctx),
  );

/**
 * Creates `<AsyncAPIPage />` from your own UI. It takes the props of the body of the pages of `asyncapiPlugin()`, reads
 * its document from the data route of the document, and renders nothing until the document has loaded. On the server,
 * a document without a data route fails the render.
 */
export function createAsyncAPIRenderer({
  components,
  storageKeyPrefix = "vuesho-asyncapi-",
  generateTypeScriptDefinitions = defaultTypeScriptDefinitions,
  highlighter,
  ...render
}: CreateAsyncAPIRendererOptions): DefineComponent<AsyncAPIPageProps> {
  const {
    Operation,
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
    generateTypeScriptDefinitions,
    components: {
      SchemaUI,
      // This fills in the Markdown, code block and heading that the page didn't replace.
      ...createPageComponents({ highlighter, components: { Markdown, CodeBlock, Heading } }),
      Layout,
      ...layouts,
    },
  };

  return defineDocumentPage<AsyncAPIPageProps, AsyncAPIDocumentData>({
    name: "asyncapi",
    label: "AsyncAPI",
    props: {
      /** The ID of the document in `input`. */
      document: { type: String, required: true },
      operations: Array as PropType<OperationItem[]>,
      showTitle: Boolean,
      showDescription: Boolean,
    },
    setup(props, data) {
      const runtime = computed<AsyncAPIRuntime>(() => ({
        doc: dereferenceBundledDocument(data.value.document),
        storageKeyPrefix,
      }));
      const servers = computed(() => getServers(runtime.value.doc.dereferenced));
      provide(AsyncAPIKey, runtime);
      provide(RenderContextKey, ctx);

      return () => {
        const { dereferenced } = runtime.value.doc;
        const { showTitle, showDescription } = props;
        // Operations can share titles, so their anchors are made unique, like the headings of the static data.
        const slugger = new Slugger();
        const anchors = new Map<OperationItem, string>();
        for (const item of showTitle ? (props.operations ?? []) : []) {
          const operation = getOperation(dereferenced, item.id);
          anchors.set(
            item,
            slugger.slug(operation ? getOperationDisplayName(item.id, operation) : item.id),
          );
        }

        return h(ServerProvider, { servers: servers.value, storageKeyPrefix }, () =>
          h(
            Layout,
            { operations: props.operations },
            {
              operation: ({ item }: { item: OperationItem }) =>
                h(Operation, {
                  key: item.id,
                  id: item.id,
                  anchor: anchors.get(item),
                  showTitle,
                  showDescription,
                }),
            },
          ),
        );
      };
    },
  });
}

const DefaultLayout = defineComponent({
  name: "AsyncAPILayout",
  props: {
    operations: Array as PropType<OperationItem[]>,
  },
  slots: Object as SlotsType<{
    operation: { item: OperationItem };
  }>,
  setup(props, { slots }) {
    return () =>
      h(
        Fragment,
        (props.operations ?? []).map((item) => slots.operation({ item })),
      );
  },
});
