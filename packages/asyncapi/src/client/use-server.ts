// Ported from `packages/asyncapi/src/utils/use-server.tsx` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import {
  defineComponent,
  inject,
  provide,
  toRef,
  type InjectionKey,
  type PropType,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";
import { idToTitle } from "@vuesho/api-docs";
import { useServerStore } from "@vuesho/api-docs/ui/utils/use-server-store";
import { getDefaultValues, resolveServerUrl } from "../document/server-url";
import type { ServerObject } from "../types";

export interface SelectedServer {
  id: string;
  title: string;
  variables: Record<string, string>;
}

export interface ServerContext {
  /** The servers by ID. */
  servers: Readonly<Ref<Record<string, ServerObject>>>;
  server: Readonly<Ref<SelectedServer | null>>;
  /**
   * The URL of the selected server, with its variables filled. With the ID of a server, it gives the URL of that server
   * as the document declares it, variables included.
   */
  resolveUrl: (id?: string) => string | undefined;
  setServer: (serverId: string) => void;
  setServerVariables: (value: Record<string, string>) => void;
}

const ServerKey: InjectionKey<ServerContext> = Symbol.for("fd-asyncapi-server");
const keyOfServer = (server: SelectedServer) => server.id;

/** Gives the servers of the page or of the channel of an operation, and the selected one. */
export function useServer(): ServerContext {
  const ctx = inject(ServerKey, null);
  if (!ctx)
    throw new Error(
      "[Vuesho] `useServer()` is called outside an AsyncAPI page: call it in a component under a page that `createAsyncAPIRenderer()` created.",
    );

  return ctx;
}

/** Provides the selected server, one of `servers`, to the components under it, and stores it under `storageKeyPrefix`. */
export const ServerProvider = defineComponent({
  name: "ServerProvider",
  props: {
    servers: { type: Object as PropType<Record<string, ServerObject>>, required: true },
    storageKeyPrefix: { type: String, required: true },
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    function resolve(id: string): SelectedServer | null {
      const server = props.servers[id];
      if (!server) return null;

      return { id, title: server.title ?? idToTitle(id), variables: getDefaultValues(server) };
    }
    const store = useServerStore({
      storageKey: () => `${props.storageKeyPrefix}server-url`,
      keyOf: keyOfServer,
      resolve,
      defaultKey: Object.keys(props.servers)[0],
    });
    provide(ServerKey, {
      servers: toRef(props, "servers"),
      server: store.server,
      resolveUrl(id) {
        const server = store.server.value;
        const schema = props.servers[id ?? server?.id ?? ""];
        if (!schema) return;

        return resolveServerUrl(schema, id === undefined && server ? server.variables : {});
      },
      setServer: store.setServer,
      setServerVariables: store.setServerVariables,
    });

    return () => slots.default?.();
  },
});
