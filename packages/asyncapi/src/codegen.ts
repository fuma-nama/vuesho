// The code usages of `@fumadocs/asyncapi`, which the build bundles from the entry that holds them with its React UI.
// Their types are written here, on those of `@vuesho/api-docs`, so the declarations of the build don't follow the
// types of that entry.
import {
  createCodeUsageGeneratorRegistry as createRegistry,
  registerDefaultCodeUsages as registerDefault,
} from "@fumadocs/asyncapi/ui";
import type * as Shared from "@vuesho/api-docs";
import type { OperationObject } from "./types";

export interface CodeUsageData {
  /** The protocol of the selected server, like `ws`, `mqtt` or `kafka`. */
  protocol: string;
  /** The URL of the selected server, with its variables. */
  server: string;
  /** The channel address with its parameters, like a topic or a WebSocket path. */
  address: string;
  /** Readers receive the messages, otherwise they send them. */
  received: boolean;
  /** The selected message, with its example. */
  message?: { name: string; contentType?: string; headers?: unknown; payload?: unknown };
  /** The bindings of the protocol of the server on the server, the channel, the operation and the message. */
  bindings: Partial<Record<"server" | "channel" | "operation" | "message", object>>;
}

export interface CodeUsageContext {
  /** The URL that connects for URL protocols like `ws`, with API keys in the query as placeholders. */
  url?: string;
}

export type CodeUsageGeneratorRegistry = Shared.CodeUsageGeneratorRegistry<
  CodeUsageData,
  CodeUsageContext
>;

export const createCodeUsageGeneratorRegistry: (
  inherit?: CodeUsageGeneratorRegistry,
) => CodeUsageGeneratorRegistry = createRegistry;

/** Adds the generators of `js` and `python`. */
export const registerDefaultCodeUsages: (
  registry: CodeUsageGeneratorRegistry,
) => CodeUsageGeneratorRegistry = registerDefault;

/** The registry of an operation: the generators of `registry`, and the samples of its `x-codeSamples`. */
export function createOperationRegistry(
  registry: CodeUsageGeneratorRegistry,
  operation: OperationObject,
): CodeUsageGeneratorRegistry {
  const out = createCodeUsageGeneratorRegistry(registry);
  for (const item of operation["x-codeSamples"] ?? []) out.addInline(item);
  return out;
}
