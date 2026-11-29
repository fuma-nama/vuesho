// Ported from `packages/openapi/src/utils/create-page.tsx` of Fumadocs at `fumadocs-openapi@12.6.7`.

import {
  computed,
  defineComponent,
  Fragment,
  h,
  inject,
  onMounted,
  provide,
  shallowRef,
  toValue,
  watch,
  type Component,
  type DefineComponent,
  type InjectionKey,
  type MaybeRefOrGetter,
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
import type { OpenAPIDocumentData } from "../route";
import type { OpenAPIPageProps, OperationItem, WebhookItem } from "../pages/builder";
import {
  createCodeUsageGeneratorRegistry,
  registerDefault,
  type CodeUsageGeneratorRegistry,
  type InlineCodeUsageGenerator,
} from "../requests";
import { defaultAdapters, type MediaAdapter } from "../requests/media";
import type {
  Awaitable,
  Document,
  HttpMethods,
  OperationObject,
  PathItemObject,
  ServerObject,
} from "../types";
import type { PlaygroundClientOptions } from "../playground/options";
import type { ExampleRequest, PageOperationProps, ResponseTab } from "./operation";
import { ServerProvider } from "./use-server";

/** The components the UI renders through, so a page can replace them. */
export interface OpenAPIComponents extends PageComponents {
  /** Renders JSON schema definitions for request and response bodies. */
  SchemaUI: Component<SchemaUIOptions>;
}

export interface GenerateTypeScriptDefinitionsContext {
  /** The name of the root type, like `CreatePetRequest`. */
  name: string;
  /** Includes the properties marked `readOnly`, which readers receive. */
  readOnly: boolean;
  /** Includes the properties marked `writeOnly`, which readers send. */
  writeOnly: boolean;
  document: Document;
}

export interface OpenAPIRuntimeOptions {
  /** Adapters for more media types. */
  mediaAdapters?: Record<string, MediaAdapter>;
  /**
   * The prefix for storage keys, which keeps the state of several OpenAPI instances apart.
   *
   * @defaultValue `vuesho-openapi-`
   */
  storageKeyPrefix?: string;
  /** The code usage generators for every endpoint. */
  codeUsages?: CodeUsageGeneratorRegistry;
  /** Gives one endpoint's code usages. */
  generateCodeSamples?: (options: {
    path: string;
    operation: OperationObject;
    method: HttpMethods;
    pathItem: PathItemObject;
  }) => InlineCodeUsageGenerator[];
  /**
   * Generates TypeScript definitions from a JSON schema. `false` turns them off.
   */
  generateTypeScriptDefinitions?:
    | ((
        schema: JsonSchema,
        ctx: GenerateTypeScriptDefinitionsContext,
      ) => Awaitable<string | undefined>)
    | false;
}

/**
 * The document and the request options of the page, which `useOpenAPI()` reads.
 */
export interface OpenAPIRuntime extends OpenAPIRuntimeOptions {
  doc: DereferencedDocument<Document>;
  /** The URL of the proxy of the site, from `proxy` of `openapiPlugin()`. */
  proxyUrl?: string;
  /** The URL of the OAuth page of the site, which OAuth flows redirect to instead of the page. */
  oauthRedirectUrl?: string;
  mediaAdapters: Record<string, MediaAdapter>;
  storageKeyPrefix: string;
}

/** The props of the component of `playground` in `components`. */
export interface APIPlaygroundProps {
  path: string;
  method: HttpMethods;
  operation: OperationObject;
  pathItem: PathItemObject;
}

export interface OperationPlaygroundOptions extends PlaygroundClientOptions {
  /**
   * Enables the interactive API playground on operation pages.
   *
   * @defaultValue true
   */
  enabled?: boolean;
}

/**
 * The props of `Layout`, the layout of the whole page: its operations and webhooks, each rendered by the slot
 * `operation` or `webhook`, which receives the item.
 */
export interface PageLayoutProps {
  operations?: OperationItem[];
  webhooks?: WebhookItem[];
}

/** The props of `OperationLayout`, whose slots are the parts of an operation. */
export interface OperationLayoutProps {
  path: string;
  operation: OperationObject;
  method: HttpMethods;
  pathItem: PathItemObject;
}

/** The props of `RequestTabs`, the example requests of a webhook. */
export interface RequestTabsProps {
  route: string;
  items: ExampleRequest[];
  method: HttpMethods;
  pathItem: PathItemObject;
  operation: OperationObject;
}

/**
 * The parts of the UI a page replaces, besides those of `OpenAPIComponents`. A layout receives the parts it lays out as
 * named slots, and reads the render options with `useRenderContext()`.
 */
export interface OpenAPILayoutComponents {
  /** Renders one of the page's operations or webhooks. */
  Operation: Component<PageOperationProps>;
  /** Wraps the rendered operations and webhooks, with `PageLayoutProps`. */
  Layout?: Component<PageLayoutProps>;
  /**
   * An operation's layout, with the slots `header`, `description`, `api-example`, `api-playground`, `auth-schemes`,
   * `parameters`, `body`, `responses` and `callbacks`.
   */
  OperationLayout?: Component<OperationLayoutProps>;
  /**
   * A webhook's layout, with the slots `header`, `description`, `auth-schemes`, `parameters`, `body`, `requests`,
   * `responses` and `callbacks`.
   */
  WebhookLayout?: Component;
  /**
   * An operation's examples layout, with the slots `selector`, `usage-tabs` and `response-tabs`. The `selector` slot,
   * which selects an example request, is only used with `APIExampleUsageTabs`, since the default usage tabs put it in
   * their title.
   */
  APIExampleLayout?: Component;
  /** An operation's code usages, from its generators. */
  APIExampleUsageTabs?: Component<{ generators: CodeUsageGeneratorRegistry }>;
  /** An operation's example responses. */
  ResponseTabs?: Component<{ tabs: ResponseTab[] }>;
  /** A webhook's example requests. */
  RequestTabs?: Component<RequestTabsProps>;
  /**
   * Replaces the operations' playground, and receives the operation. The `playground` options only apply to the default
   * playground.
   */
  Playground?: Component<APIPlaygroundProps>;
}

/**
 * The options the UI renders with, which `useRenderContext()` reads.
 */
export interface OpenAPIRenderOptions {
  /**
   * The code block highlighter, or a function that loads it. Defaults to `getHighlighter()` from `vuesho/client`: the
   * built-in highlighter with the site's code themes, loaded when a code block needs it.
   */
  highlighter?: DynamicCodeblockProps["highlighter"];

  /** Shows the full response schema, not only the example response and the TypeScript definitions. @default true */
  showResponseSchema?: boolean;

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

  /** The API playground. */
  playground?: OperationPlaygroundOptions;
}

/**
 * The render options of the page, which `useRenderContext()` reads.
 */
export interface RenderContext extends OpenAPIRenderOptions {
  components: OpenAPIComponents & Omit<OpenAPILayoutComponents, "Operation">;
}

export interface CreateOpenAPIRendererOptions extends OpenAPIRuntimeOptions, OpenAPIRenderOptions {
  components: Partial<PageComponents> & {
    SchemaUI: Component<SchemaUIOptions>;
  } & OpenAPILayoutComponents;
}

const formatOutsidePageError = (name: string) =>
  `[Vuesho] \`${name}()\` is called outside an OpenAPI page: call it in a component under a page that \`createOpenAPIRenderer()\` created.`;

const OpenAPIKey: InjectionKey<Readonly<Ref<OpenAPIRuntime>>> = Symbol.for("fd-openapi");
const RenderContextKey: InjectionKey<RenderContext> = Symbol.for("fd-openapi-render");

/**
 * Gives the runtime of the API page: the document and the request options.
 */
export function useOpenAPI(): Readonly<Ref<OpenAPIRuntime>> {
  const ctx = inject(OpenAPIKey, null);
  if (!ctx) throw new Error(formatOutsidePageError("useOpenAPI"));

  return ctx;
}

/** Gives the components the UI renders its content through. */
export function useComponents(): OpenAPIComponents {
  return useRenderContext().components;
}

/**
 * Gives the render options of the page, under a page that `createOpenAPIRenderer()` created.
 */
export function useRenderContext(): RenderContext {
  const ctx = inject(RenderContextKey, null);
  if (!ctx) throw new Error(formatOutsidePageError("useRenderContext"));

  return ctx;
}

/**
 * Generates the TypeScript definitions of a JSON schema, or `undefined` when they are turned off. A generator that
 * returns a promise fills the ref once the page is mounted.
 */
// The source renders an async value on the server too, with React's `use()`, which hydrates once the promise resolves.
// Here the server leaves it out: the browser would hydrate with `undefined` until the promise resolves, which
// mismatches the server's HTML, and no public API carries the value with the page.
export function useTypeScriptDefinitions(
  schema: MaybeRefOrGetter<JsonSchema | undefined>,
  options: MaybeRefOrGetter<
    Pick<GenerateTypeScriptDefinitionsContext, "name" | "readOnly" | "writeOnly">
  >,
): Readonly<Ref<string | undefined>> {
  const runtime = useOpenAPI();
  const result = computed(() => {
    const { generateTypeScriptDefinitions, doc } = runtime.value;
    const value = toValue(schema);
    if (!value || !generateTypeScriptDefinitions) return;
    return generateTypeScriptDefinitions(value, {
      ...toValue(options),
      document: doc.bundled,
    });
  });
  const out = shallowRef(result.value instanceof Promise ? undefined : result.value);

  onMounted(() => {
    watch(
      result,
      (value, _, onCleanup) => {
        let current = true;
        onCleanup(() => {
          current = false;
        });
        void Promise.resolve(value).then((code) => {
          if (current) out.value = code;
        });
      },
      { immediate: true },
    );
  });
  return out;
}

let defaultCodeUsages: CodeUsageGeneratorRegistry | undefined;

/** The generator of TypeScript definitions loads when a definition is first generated. */
const defaultTypeScriptDefinitions: NonNullable<
  OpenAPIRuntimeOptions["generateTypeScriptDefinitions"]
> = (schema, ctx) =>
  import("@vuesho/api-docs/json-schema/typescript").then((mod) =>
    mod.generateTypeScriptDefinitions(schema, ctx),
  );

/**
 * Creates `<OpenAPIPage />` from your own UI. It takes the props of the body of the pages of `openapiPlugin()`, reads
 * its document from the data route of the document, and renders nothing until the document has loaded. On the server,
 * a document without a data route fails the render.
 */
export function createOpenAPIRenderer({
  components,
  codeUsages = (defaultCodeUsages ??= registerDefault(createCodeUsageGeneratorRegistry())),
  generateTypeScriptDefinitions = defaultTypeScriptDefinitions,
  mediaAdapters,
  storageKeyPrefix = "vuesho-openapi-",
  generateCodeSamples,
  highlighter,
  ...render
}: CreateOpenAPIRendererOptions): DefineComponent<OpenAPIPageProps> {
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
    components: {
      SchemaUI,
      // This fills in the Markdown, code block and heading that the page didn't replace.
      ...createPageComponents({ highlighter, components: { Markdown, CodeBlock, Heading } }),
      Layout,
      ...layouts,
    },
  };

  return defineDocumentPage<OpenAPIPageProps, OpenAPIDocumentData>({
    name: "openapi",
    label: "OpenAPI",
    props: {
      /** The ID of the document in `input`. */
      document: { type: String, required: true },
      operations: Array as PropType<OperationItem[]>,
      webhooks: Array as PropType<WebhookItem[]>,
      showTitle: Boolean,
      showDescription: Boolean,
    },
    setup(props, data) {
      const runtime = computed<OpenAPIRuntime>(() => ({
        codeUsages,
        generateTypeScriptDefinitions,
        generateCodeSamples,
        doc: dereferenceBundledDocument(data.value.document),
        proxyUrl: data.value.proxyUrl,
        oauthRedirectUrl: data.value.oauthRedirectUrl,
        mediaAdapters: { ...defaultAdapters, ...mediaAdapters },
        storageKeyPrefix,
      }));
      provide(OpenAPIKey, runtime);
      provide(RenderContextKey, ctx);

      /** The UI of the operation of a path or a webhook, which fails when the document has none. */
      function renderOperation(type: "operation" | "webhook", name: string, method: HttpMethods) {
        const { dereferenced, resolve } = runtime.value.doc;
        const what = type === "operation" ? "path" : "webhook";
        const pathItem = resolve(
          type === "operation" ? dereferenced.paths?.[name] : dereferenced.webhooks?.[name],
        );
        if (!pathItem)
          throw new Error(`[Vuesho] The ${what} ${name} isn't in the OpenAPI document.`);
        const operation = pathItem[method];
        if (!operation) {
          throw new Error(
            `[Vuesho] The ${what} ${name} of the OpenAPI document has no method ${method}.`,
          );
        }
        return h(Operation, {
          key: `${name}:${method}`,
          type,
          path: type === "operation" ? name : `/${name}`,
          method,
          operation,
          pathItem,
          showTitle: props.showTitle,
          showDescription: props.showDescription,
        });
      }

      return () => {
        const servers = runtime.value.doc.dereferenced.servers as ServerObject[] | undefined;
        return h(ServerProvider, { servers, storageKeyPrefix }, () =>
          h(
            Layout,
            { operations: props.operations, webhooks: props.webhooks },
            {
              operation: ({ item }: { item: OperationItem }) =>
                renderOperation("operation", item.path, item.method),
              webhook: ({ item }: { item: WebhookItem }) =>
                renderOperation("webhook", item.name, item.method),
            },
          ),
        );
      };
    },
  });
}

const DefaultLayout = defineComponent({
  name: "OpenAPILayout",
  props: {
    operations: Array as PropType<OperationItem[]>,
    webhooks: Array as PropType<WebhookItem[]>,
  },
  slots: Object as SlotsType<{
    operation: { item: OperationItem };
    webhook: { item: WebhookItem };
  }>,
  setup(props, { slots }) {
    return () =>
      h(Fragment, [
        ...(props.operations ?? []).map((item) => slots.operation({ item })),
        ...(props.webhooks ?? []).map((item) => slots.webhook({ item })),
      ]);
  },
});
