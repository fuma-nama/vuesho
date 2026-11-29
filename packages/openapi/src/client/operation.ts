// Ported from `packages/openapi/src/operation.tsx` of Fumadocs at `fumadocs-openapi@12.6.7`.

import {
  computed,
  defineComponent,
  h,
  inject,
  provide,
  shallowRef,
  toValue,
  type ComputedRef,
  type InjectionKey,
  type MaybeRefOrGetter,
  type PropType,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { joinURL } from "@vuesho/api-docs";
import { getRaw, sample } from "@vuesho/api-docs/json-schema";
import { resolveOperation, type OperationInfo as ResolvedOperation } from "../document/operation";
import { getExampleValue, getPreferredType } from "../document/schema";
import {
  createCodeUsageGeneratorRegistry,
  encodeRequestData,
  pathnameFromRequest,
  type CodeUsageGeneratorRegistry,
  type InlineCodeUsageGenerator,
  type RawRequestData,
  type RequestData,
} from "../requests";
import { getExampleRequests } from "./example-requests";
import type {
  HttpMethods,
  OperationObject,
  PathItemObject,
  ResponseObject,
  ServerObject,
} from "../types";
import { useOpenAPI } from "./create-page";
import { ServerProvider, useServer } from "./use-server";

export type {
  OperationCallback,
  OperationParameter,
  OperationParameters,
  OperationResponse,
  OperationSecurity,
} from "../document/operation";

/** An operation and its resolved details, all read-only. */
export interface OperationInfo extends Omit<ResolvedOperation, "resolvedParameters"> {
  /** The generators of code usages, with the inline code samples of the operation. */
  codeUsages: CodeUsageGeneratorRegistry;
}

export interface ExampleRequest {
  id: string;
  name: string;
  description?: string;
  data: RawRequestData;
  encoded: RequestData;
  /** The pathname of the request, with the path parameters and the query encoded. */
  pathname: string;
}

export interface ResponseExample {
  /**
   * The example data, defined by the document or generated.
   */
  sample: unknown;

  label: string;

  /**
   * The description, in Markdown.
   */
  description?: string;
}

export interface ResponseTab {
  /**
   * The HTTP status code.
   */
  code: string;

  response: ResponseObject;
  /**
   * The media type of the response.
   */
  mediaType: string | null;

  examples?: ResponseExample[];
}

/** The props of the component that renders an operation or a webhook of a page. */
export interface PageOperationProps {
  type: "operation" | "webhook";
  path: string;
  method: HttpMethods;
  operation: OperationObject;
  pathItem: PathItemObject;
  showTitle?: boolean;
  showDescription?: boolean;
}

interface OperationState {
  info: OperationInfo;
  examples: ExampleRequest[];
  selected: Ref<string | undefined>;
  /** The selected example as it is now, a new object each time it is selected or updated. */
  example: ComputedRef<ExampleRequest | undefined>;
  setExample: (id: string) => void;
  update: (data: RawRequestData, encoded?: RequestData) => void;
}

const OperationKey: InjectionKey<Readonly<Ref<OperationState>>> =
  Symbol.for("fd-openapi-operation");

/**
 * Provides the context of an operation, which the composables of operations read: its resolved details, its example
 * requests and the selected one. A selection or an update of an example renders again only what reads the example, not
 * the whole operation.
 */
export const OperationProvider = defineComponent({
  name: "OperationProvider",
  props: {
    /** @defaultValue 'operation' */
    type: { type: String as PropType<"operation" | "webhook">, default: "operation" },
    path: { type: String, required: true },
    method: { type: String as PropType<HttpMethods>, required: true },
    operation: { type: Object as PropType<OperationObject>, required: true },
    pathItem: { type: Object as PropType<PathItemObject>, required: true },
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    const runtime = useOpenAPI();
    const state = computed<OperationState>(() => {
      const { type, path, method, operation, pathItem } = props;
      const { codeUsages: inherit, generateCodeSamples, mediaAdapters } = runtime.value;
      const { resolvedParameters, ...resolved } = resolveOperation(runtime.value.doc, {
        type,
        path,
        method,
        operation,
        pathItem,
      });

      const codeUsages = createCodeUsageGeneratorRegistry(inherit);
      if (type === "operation") {
        for (const gen of generateCodeSamples?.({ path, operation, method, pathItem }) ?? []) {
          codeUsages.addInline(gen);
        }
        for (const inline of operation["x-codeSamples"] ?? []) {
          codeUsages.addInline(inline as InlineCodeUsageGenerator);
        }
      }

      const examples = getExampleRequests({
        path,
        method,
        requestBody: resolved.requestBody,
        parameters: resolvedParameters,
        mediaAdapters,
      }) as ExampleRequest[];
      for (const item of examples) {
        item.pathname = pathnameFromRequest(path, item.encoded);
      }

      return {
        info: { ...resolved, codeUsages },
        examples,
        ...createExampleStore(
          examples,
          operation["x-exclusiveCodeSample"] ??
            operation["x-selectedCodeSample"] ??
            examples[0]?.id,
          path,
          (data) => encodeRequestData(data, mediaAdapters, resolvedParameters),
        ),
      };
    });
    provide(OperationKey, state);

    return () => {
      const { operation, pathItem } = props;
      const servers = operation.servers ?? pathItem.servers;
      if (!servers) return slots.default?.();

      return h(
        ServerProvider,
        { servers: servers as ServerObject[], storageKeyPrefix: runtime.value.storageKeyPrefix },
        slots,
      );
    };
  },
});

function createExampleStore(
  examples: ExampleRequest[],
  initial: string | undefined,
  path: string,
  encode: (data: RawRequestData) => RequestData,
): Pick<OperationState, "selected" | "example" | "setExample" | "update"> {
  const selected = shallowRef(initial);
  // Items are updated in place, so each update bumps a revision.
  const revision = shallowRef(0);

  return {
    selected,
    example: computed(() => {
      void revision.value;
      const item = examples.find((item) => item.id === selected.value);
      return item && { ...item };
    }),
    setExample(id) {
      if (!examples.some((item) => item.id === id)) return;
      selected.value = id;
    },
    update(data, encoded = encode(data)) {
      const item = examples.find((item) => item.id === selected.value);
      if (!item) return;
      // The change stays on the item, so selecting it again keeps it.
      item.data = data;
      item.encoded = encoded;
      item.pathname = pathnameFromRequest(path, encoded);
      revision.value++;
    },
  };
}

function useOperationState(): Readonly<Ref<OperationState>> {
  const ctx = inject(OperationKey, null);
  if (!ctx)
    throw new Error(
      "[Vuesho] The composables of an operation are called outside `<OperationProvider>`: call them in a component under it.",
    );

  return ctx;
}

export function useOperation(): Readonly<Ref<OperationInfo>> {
  const state = useOperationState();
  return computed(() => state.value.info);
}

/**
 * Gives the example requests of the operation and the selected one. It doesn't follow the updates of items, so use
 * `useExampleRequest()` for the data of the selected one.
 */
export function useExampleRequests(): {
  items: Readonly<Ref<ExampleRequest[]>>;
  selected: Readonly<Ref<string | undefined>>;
  select: (id: string) => void;
  /** Updates the data of the selected example. */
  update: (data: RawRequestData) => void;
} {
  const state = useOperationState();

  return {
    items: computed(() => state.value.examples),
    selected: computed(() => state.value.selected.value),
    select: (id) => state.value.setExample(id),
    update: (data) => state.value.update(data),
  };
}

/**
 * Gives the data of the selected example request, following its updates.
 */
export function useExampleRequest(): Readonly<Ref<RawRequestData | undefined>> {
  const state = useOperationState();
  return computed(() => state.value.example.value?.data);
}

/**
 * Generates the code usage of the selected example request with the generator `id`.
 *
 * @returns `undefined` when the generator or the example is unavailable
 */
export function useCodeUsage(id: MaybeRefOrGetter<string>): Readonly<Ref<string | undefined>> {
  const runtime = useOpenAPI();
  const state = useOperationState();
  const { server, resolveUrl } = useServer();

  return computed(() => {
    const codegen = state.value.info.codeUsages.get(toValue(id));
    const { encoded, pathname } = state.value.example.value ?? {};
    if (!encoded || !pathname || !codegen) return;

    return codegen.generate(
      // A sample without a server points to a placeholder host, not to the docs site.
      {
        ...encoded,
        url: server.value ? resolveUrl(pathname) : joinURL("https://example.com", pathname),
      },
      {
        mediaAdapters: runtime.value.mediaAdapters,
        custom: null,
      },
    );
  });
}

/**
 * Gives the responses of the operation, with example values of their preferred media type.
 */
export function useResponseExamples(): Readonly<Ref<ResponseTab[]>> {
  const runtime = useOpenAPI();
  const state = useOperationState();
  const t = useTranslations({ note: "operation page" });

  return computed(() => {
    const { resolve } = runtime.value.doc;
    const tabs: ResponseTab[] = [];

    for (const { status: code, response, content } of state.value.info.responses) {
      const media = getPreferredType(content) ?? null;
      const responseOfType = media ? content[media] : null;
      const tab: ResponseTab = { code, response, mediaType: media };

      if (responseOfType?.examples) {
        tab.examples = [];

        for (const [key, item] of Object.entries(responseOfType.examples)) {
          const example = resolve(item);
          const sample = getExampleValue(example);
          // An example can have no value, like one with only `externalValue`.
          if (sample === undefined) continue;

          tab.examples.push({
            label:
              example.summary ??
              t("Example {key}", {
                variables: { key },
              }),
            sample,
            description: example.description,
          });
        }
      } else if (responseOfType?.example !== undefined) {
        tab.examples = [{ label: t("Example"), sample: getRaw(responseOfType.example) }];
      } else if (responseOfType?.schema) {
        // The properties hidden from responses are left out, as in Schema UI.
        const value = sample(responseOfType.schema, { skipWriteOnly: true });
        tab.examples = [{ label: t("Example"), sample: value }];
      }

      tabs.push(tab);
    }

    return tabs;
  });
}
