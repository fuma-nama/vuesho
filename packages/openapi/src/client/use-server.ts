// Ported from `packages/openapi/src/utils/use-server.tsx` of Fumadocs at `fumadocs-openapi@12.6.7`.

import {
  defineComponent,
  inject,
  onMounted,
  provide,
  shallowRef,
  toRef,
  type InjectionKey,
  type PropType,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";
import { joinURL, resolveServerUrl } from "@vuesho/api-docs";
import { useServerStore } from "@vuesho/api-docs/ui/utils/use-server-store";
import type { ServerObject } from "../types";

export interface SelectedServer {
  url: string;
  name?: string;
  variables: Record<string, string>;
}

export interface ServerContext {
  servers: Readonly<Ref<ServerObject[] | undefined>>;
  server: Readonly<Ref<SelectedServer | null>>;
  /**
   * The URL of `pathname` on the selected server, with the server variables resolved.
   *
   * Relative server URLs are resolved against the page origin, which also serves the request when no server is selected
   * or its URL is invalid. On the server and during hydration the origin is unknown, so `https://example.com` takes its
   * place.
   */
  resolveUrl: (pathname?: string) => string;
  setServer: (value: string) => void;
  setServerVariables: (value: Record<string, string>) => void;
}

const ServerKey: InjectionKey<ServerContext> = Symbol.for("fd-openapi-server");
const keyOfServer = (server: SelectedServer) => server.url;

export function useServer(): ServerContext {
  const ctx = inject(ServerKey, null);
  if (!ctx)
    throw new Error(
      "[Vuesho] `useServer()` is called outside an OpenAPI page: call it in a component under a page that `createOpenAPIRenderer()` created.",
    );

  return ctx;
}

/** Provides the selected server, one of `servers`, to the operations under it, and stores it under `storageKeyPrefix`. */
export const ServerProvider = defineComponent({
  name: "ServerProvider",
  props: {
    servers: { type: Array as PropType<ServerObject[]>, default: undefined },
    storageKeyPrefix: { type: String, required: true },
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    const store = useServerStore({
      storageKey: () => `${props.storageKeyPrefix}server-url`,
      keyOf: keyOfServer,
      resolve(url): SelectedServer | null {
        const server = props.servers?.find((item) => item.url === url);
        if (!server) return null;

        return { name: server.name, url, variables: getDefaultValues(server) };
      },
      defaultKey: props.servers?.[0]?.url,
    });
    // The origin of the page is unknown on the server and during hydration.
    const isClient = shallowRef(false);
    onMounted(() => {
      isClient.value = true;
    });

    provide(ServerKey, {
      servers: toRef(props, "servers"),
      server: store.server,
      resolveUrl(pathname = "") {
        const server = store.server.value;
        const origin = isClient.value ? window.location.origin : "https://example.com";
        const base = (
          (server && URL.parse(resolveServerUrl(server.url, server.variables), origin)) ||
          new URL(origin)
        ).href;

        return pathname ? joinURL(base, pathname) : base;
      },
      setServer: store.setServer,
      setServerVariables: store.setServerVariables,
    });

    return () => slots.default?.();
  },
});

function getDefaultValues(server: ServerObject): Record<string, string> {
  const out: Record<string, string> = {};
  if (!server.variables) return out;

  for (const [k, v] of Object.entries(server.variables)) {
    if (v.default !== undefined) out[k] = String(v.default);
  }

  return out;
}
