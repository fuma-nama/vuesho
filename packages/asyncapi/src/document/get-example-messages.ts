// Copied from `packages/asyncapi/src/utils/get-example-messages.ts` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import { getRaw, sample, type JsonSchema } from "@vuesho/api-docs/json-schema";
import type { MessageObject } from "../types";
import type { MessageSchema } from "./schema";

export interface ExampleMessageItem {
  /** Unique in the message. */
  id: string;
  name: string;
  /** The summary of the example. */
  description?: string;
  headers?: unknown;
  payload?: unknown;
}

/**
 * The examples of a message, or one generated from its schemas when none of them has headers or a payload.
 */
export function getExampleMessages(
  message: MessageObject,
  {
    headers,
    payload,
    received,
  }: { headers?: MessageSchema; payload?: MessageSchema; received: boolean },
): ExampleMessageItem[] {
  const out: ExampleMessageItem[] = [];
  const examples = message.examples ?? [];

  for (let i = 0; i < examples.length; i++) {
    const example = examples[i];
    if (example.headers === undefined && example.payload === undefined) continue;
    // The values of an example are plain objects, so `getRaw` unwraps the magic proxies.
    out.push({
      id: String(i),
      name: example.name || `Example ${i + 1}`,
      description: example.summary,
      headers: getRaw(example.headers),
      payload: getRaw(example.payload),
    });
  }
  if (out.length > 0) return out;

  const item: ExampleMessageItem = { id: "default", name: "Example" };
  // Without the properties hidden from readers, as in the Schema UI.
  const options = { skipReadOnly: !received, skipWriteOnly: received };
  if (headers?.schemaFormat === undefined && typeof headers?.schema === "object")
    item.headers = sample(headers.schema as JsonSchema, options);
  if (payload?.schemaFormat === undefined && typeof payload?.schema === "object")
    item.payload = sample(payload.schema as JsonSchema, options);
  if (item.headers !== undefined || item.payload !== undefined) out.push(item);

  return out;
}
