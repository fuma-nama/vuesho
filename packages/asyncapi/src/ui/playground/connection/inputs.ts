import { computed, type ComputedRef } from "vue";
import { dereference, type JsonSchema } from "@vuesho/api-docs/json-schema";
import type { FieldEntry } from "@vuesho/api-docs/ui/components/playground/fields";
import type { AsyncAPI } from "@vuesho/asyncapi";
import {
  useOperation,
  type OperationParameter,
  type SecurityRequirement,
} from "@vuesho/asyncapi/client";
import { useBindings } from "../../bindings";
import { useSecurityGroups } from "../../operation/auth";

export interface ConnectionInputs {
  /** The lists of alternative schemes, one of each list being required. */
  auth: SecurityRequirement[][];
  parameters: OperationParameter[];
  /** The query from the WebSocket binding of the channel, whose optional values can be unset. */
  query: FieldEntry[];
}

/** Gives what readers enter before they connect. */
export function useConnectionInputs(): ComputedRef<ConnectionInputs> {
  const operation = useOperation();
  const auth = useSecurityGroups();
  const bindings = useBindings(() => operation.value.channel.bindings);
  const query = computed(() => {
    const out: FieldEntry[] = [];
    const binding = bindings.value.get("ws") as AsyncAPI.WsChannelBinding | undefined;
    const schema = dereference(binding?.query);
    if (typeof schema !== "object" || !schema?.properties) return out;

    for (const [name, property] of Object.entries(schema.properties)) {
      out.push({
        fieldName: ["query", name],
        name,
        schema: property as JsonSchema,
        removal: schema.required?.includes(name) ? undefined : "unset",
      });
    }

    return out;
  });

  return computed(() => ({
    auth: auth.value,
    parameters: operation.value.parameters,
    query: query.value,
  }));
}
