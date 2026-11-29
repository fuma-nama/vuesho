import { computed, type ComputedRef } from "vue";
import { useOperationSecurity, type SecurityRequirement } from "@vuesho/asyncapi/client";

/**
 * Gives the lists of alternative security schemes, one of each list being required: the server's, then the
 * operation's when they differ.
 */
export function useSecurityGroups(): ComputedRef<SecurityRequirement[][]> {
  const security = useOperationSecurity();

  return computed(() => {
    const { server, operation } = security.value;
    const groups: SecurityRequirement[][] = [];
    if (server.length > 0) groups.push(server);
    if (
      operation.length > 0 &&
      (operation.length !== server.length ||
        operation.some((item, i) => item.scheme !== server[i].scheme))
    )
      groups.push(operation);

    return groups;
  });
}
