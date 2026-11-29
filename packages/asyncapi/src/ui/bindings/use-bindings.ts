import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue";
import { isPlainObject } from "@vuesho/stf";
import { dereference } from "@vuesho/api-docs/json-schema";
import { getBindingKey, useServer } from "@vuesho/asyncapi/client";

type Bindings = Record<string, unknown>;

/** Gives the bindings that apply to the selected server, without the specification extensions. */
export function useBindings(
  bindings: MaybeRefOrGetter<unknown>,
): ComputedRef<Map<string, Bindings>> {
  const { server, servers } = useServer();

  return computed(() => {
    const schema = server.value ? servers.value[server.value.id] : undefined;
    const protocol = schema && getBindingKey(schema.protocol);
    const out = new Map<string, Bindings>();

    for (const [key, value] of Object.entries(dereference(toValue(bindings)) ?? {})) {
      if (key.startsWith("x-") || !isPlainObject(value)) continue;
      if (protocol && key !== protocol && !(protocol === "mqtt" && key === "mqtt5")) continue;
      out.set(key, dereference(value));
    }

    return out;
  });
}
