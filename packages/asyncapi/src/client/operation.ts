// Ported from `packages/asyncapi/src/operation.tsx` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import {
  computed,
  defineComponent,
  h,
  inject,
  provide,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";
import {
  getChannelMessages,
  getServers,
  lazy,
  resolveOperation,
  toRequirements,
  type OperationInfo,
  type OperationMessage,
  type SecurityRequirement,
} from "../document/schema";
import { useAsyncAPI } from "./create-page";
import { ServerProvider, useServer } from "./use-server";

export type {
  MessageSchema,
  OperationInfo,
  OperationMessage,
  OperationParameter,
  OperationReply,
  SecurityRequirement,
} from "../document/schema";
export type { ExampleMessageItem } from "../document/get-example-messages";

/** The props of the component that renders an operation of a page. */
export interface PageOperationProps {
  id: string;
  showTitle?: boolean;
  showDescription?: boolean;
  /** The anchor of the operation when titles are shown, unique in the page. */
  anchor?: string;
}

const OperationKey: InjectionKey<Readonly<Ref<OperationInfo>>> =
  Symbol.for("fd-asyncapi-operation");

/**
 * Provides an operation of the document by its `id`, resolved once: its traits applied, and its channel, parameters,
 * messages and reply resolved. The servers of its channel are those its components select from.
 */
export const OperationProvider = defineComponent({
  name: "OperationProvider",
  props: {
    id: { type: String, required: true },
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    const asyncapi = useAsyncAPI();
    const resolved = computed(() => {
      const { dereferenced } = asyncapi.value.doc;
      const info = resolveOperation(dereferenced, props.id);
      if (!info)
        throw new Error(`[Vuesho] The operation ${props.id} isn't in the AsyncAPI document.`);
      const { channel } = info;

      return {
        info,
        // A channel without servers is available on every server of the page.
        servers:
          channel.servers && channel.servers.length > 0
            ? getServers(dereferenced, channel)
            : undefined,
      };
    });
    provide(
      OperationKey,
      computed(() => resolved.value.info),
    );

    return () => {
      const { servers } = resolved.value;
      if (!servers) return slots.default?.();

      return h(
        ServerProvider,
        { servers, storageKeyPrefix: asyncapi.value.storageKeyPrefix },
        slots,
      );
    };
  },
});

/** Gives the operation of the `<OperationProvider>` above, with its details resolved. */
export function useOperation(): Readonly<Ref<OperationInfo>> {
  const ctx = inject(OperationKey, null);
  if (!ctx)
    throw new Error(
      "[Vuesho] `useOperation()` is called outside `<OperationProvider>`: call it in a component under it.",
    );

  return ctx;
}

export interface ChannelMessages {
  /** The messages that the application sends, which readers receive. */
  incoming: OperationMessage[];
  /** The messages that the application receives, which readers send. */
  outgoing: OperationMessage[];
}

/**
 * Gives the messages of every operation on the channel of the operation, with the replies on the channel. The messages
 * of the operation come first.
 */
export function useChannelMessages(): ComputedRef<ChannelMessages> {
  const asyncapi = useAsyncAPI();
  const info = useOperation();

  return computed(() => {
    const { dereferenced } = asyncapi.value.doc;
    const operation = info.value;
    const out = {} as ChannelMessages;
    // Each is computed on its first read, since a page can have many operations on the same channel.
    lazy(out, "incoming", () => getChannelMessages(dereferenced, operation, true));
    lazy(out, "outgoing", () => getChannelMessages(dereferenced, operation, false));

    return out;
  });
}

export interface OperationSecurity {
  /** One of them is required to connect to the selected server. */
  server: SecurityRequirement[];
  /** One of them is required to perform the operation, besides the one of the server. */
  operation: SecurityRequirement[];
}

/**
 * Gives the security requirements of the selected server and of the operation, which both apply.
 */
export function useOperationSecurity(): ComputedRef<OperationSecurity> {
  const info = useOperation();
  const { server, servers } = useServer();

  return computed(() => ({
    server: toRequirements(server.value ? servers.value[server.value.id]?.security : undefined),
    operation: toRequirements(info.value.operation.security),
  }));
}
