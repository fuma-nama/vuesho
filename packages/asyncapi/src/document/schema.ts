// Copied from `packages/asyncapi/src/utils/schema.ts` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import { idToTitle } from "@vuesho/api-docs";
import { dereference, getRaw, type JsonSchema } from "@vuesho/api-docs/json-schema";
import type {
  AsyncAPIObject,
  AsyncAPISchemaObject,
  ChannelObject,
  MessageObject,
  MultiFormatSchemaObject,
  OperationObject,
  OperationReplyAddressObject,
  ParameterObject,
  ReferenceObject,
  SecuritySchemeObject,
  ServerObject,
  TagObject,
} from "../types";
import { applyTraits } from "./traits";
import { getExampleMessages, type ExampleMessageItem } from "./get-example-messages";

export interface OperationParameter {
  name: string;
  parameter: ParameterObject;
  /** The schema that the Schema UI renders. */
  schema: JsonSchema;
}

export interface OperationMessage {
  /** The key of the message in its channel, unique in the operation. */
  id: string;
  /** The name to show. */
  name: string;
  /** Resolved, with its traits applied. */
  message: MessageObject;
  /** The `defaultContentType` of the document, when the message has none. */
  contentType?: string;
  /** Whether the application sends it to readers. Otherwise readers send it. */
  received: boolean;
  headers?: MessageSchema;
  payload?: MessageSchema;
  /** The examples of the message, or one generated from its schemas when it has none. */
  examples: ExampleMessageItem[];
}

export interface OperationReply {
  /** Where the reply is sent, a runtime expression like `$message.header#/replyTo`. */
  address?: OperationReplyAddressObject;
  /** The channel of the reply, whose address is unknown when `address` is set. */
  channel?: ChannelObject;
  messages: OperationMessage[];
}

/** An operation and its resolved details, all read-only. */
export interface OperationInfo {
  id: string;
  /** The action of the application that the document describes. Readers do the opposite. */
  action: "send" | "receive";
  /** Resolved, with its traits applied. */
  operation: OperationObject;
  channel: ChannelObject;
  title: string;
  description?: string;
  /** The parameters of the channel address. */
  parameters: OperationParameter[];
  messages: OperationMessage[];
  reply?: OperationReply;
}

export interface SecurityRequirement {
  /** The key in `components.securitySchemes`, or the type of an inline scheme. */
  id: string;
  scheme: SecuritySchemeObject;
}

export type MessageSchema =
  | { schema: AsyncAPISchemaObject; schemaFormat?: undefined }
  | {
      /** The schema as it is, like an Avro record or a Protobuf definition. */
      schema: unknown;
      schemaFormat: string;
    };

export function getTagDisplayName(tag: TagObject): string {
  const name = tag["x-displayName"];
  return typeof name === "string" ? name : idToTitle(tag.name);
}

export function getOperationDisplayName(id: string, operation: OperationObject): string {
  return operation.title || operation.summary || idToTitle(id);
}

/** The operation with its traits applied. */
export function getOperation(doc: AsyncAPIObject, id: string): OperationObject | undefined {
  const operation = dereference(doc.operations?.[id]);
  if (operation) return applyTraits(operation);
}

/** The key that a `$ref` points to in its parent, like `planetId` of `#/components/parameters/planetId`. */
export function getRefKey(ref: string): string {
  return ref.slice(ref.lastIndexOf("/") + 1);
}

/**
 * Resolves an operation of a document for pages: its traits are applied, and its channel, parameters, messages and
 * reply are resolved.
 */
export function resolveOperation(doc: AsyncAPIObject, id: string): OperationInfo | undefined {
  const operation = getOperation(doc, id);
  if (!operation) return;
  const channel = dereference(operation.channel);
  const parameters: OperationParameter[] = [];
  for (const [name, item] of Object.entries(channel.parameters ?? {})) {
    const parameter = dereference(item);

    parameters.push({
      name,
      parameter,
      schema: {
        type: "string",
        description: parameter.description,
        enum: parameter.enum,
        default: parameter.default,
        examples: parameter.examples,
      },
    });
  }

  return {
    id,
    action: operation.action,
    operation,
    channel,
    title: getOperationDisplayName(id, operation),
    description: operation.description,
    parameters,
    messages: getMessages(
      operation.messages,
      channel,
      doc.defaultContentType,
      operation.action === "send",
    ),
    reply: getReply(operation, doc.defaultContentType),
  };
}

/** Defines `key` as a property computed on its first read. */
export function lazy<T extends object, K extends keyof T>(obj: T, key: K, get: () => T[K]): void {
  Object.defineProperty(obj, key, {
    configurable: true,
    enumerable: true,
    get() {
      const value = get();
      Object.defineProperty(obj, key, { value, enumerable: true, configurable: true });

      return value;
    },
  });
}

/** The messages of an operation, or every message of its channel when it lists none. */
function getMessages(
  messages: (MessageObject | ReferenceObject)[] | undefined,
  channel: ChannelObject | undefined,
  defaultContentType: string | undefined,
  received: boolean,
): OperationMessage[] {
  const out: OperationMessage[] = [];

  function add(id: string, value: MessageObject | ReferenceObject) {
    const message = applyTraits(dereference(value));
    const item = {
      id,
      name: message.title || message.name || id,
      message,
      contentType: message.contentType ?? defaultContentType,
      received,
    } as OperationMessage;

    // The UI renders the details of a message when it shows them.
    lazy(item, "headers", () => resolveMultiFormatSchema(message.headers));
    lazy(item, "payload", () => resolveMultiFormatSchema(message.payload));
    lazy(item, "examples", () => getExampleMessages(message, item));
    out.push(item);
  }

  if (messages) {
    for (let i = 0; i < messages.length; i++) {
      const value = messages[i];
      // An operation references the messages of its channel, like `#/channels/root/messages/hello`.
      add("$ref" in value ? decodePointer(getRefKey(value.$ref)) : String(i), value);
    }
  } else if (channel?.messages) {
    for (const key in channel.messages) add(key, channel.messages[key]);
  }

  return out;
}

function decodePointer(segment: string): string {
  return segment.replaceAll("~1", "/").replaceAll("~0", "~");
}

function getReply(
  operation: OperationObject,
  defaultContentType: string | undefined,
): OperationReply | undefined {
  if (!operation.reply) return;
  const { address, channel, messages } = dereference(operation.reply);
  const replyChannel = dereference(channel);

  return {
    address: dereference(address),
    channel: replyChannel,
    // A reply goes the other way.
    messages: getMessages(
      messages,
      replyChannel,
      defaultContentType,
      operation.action === "receive",
    ),
  };
}

/** The operations of each document by their channels, read once for the operations of its pages. */
const operationsByChannel = new WeakMap<
  AsyncAPIObject,
  Map<unknown, [string, OperationObject][]>
>();

function listChannelOperations(document: AsyncAPIObject, channel: unknown) {
  let byChannel = operationsByChannel.get(document);
  if (!byChannel) {
    byChannel = new Map();

    for (const [id, item] of Object.entries(document.operations ?? {})) {
      const operation = dereference(item);
      // A resolved value of the magic proxy is the same object on every read.
      const own = dereference(operation.channel);
      const list = byChannel.get(own);
      if (list) list.push([id, operation]);
      else byChannel.set(own, [[id, operation]]);
    }

    operationsByChannel.set(document, byChannel);
  }

  return byChannel.get(channel) ?? [];
}

/** The messages that go one way on the channel of an operation, those of the operation first. */
export function getChannelMessages(
  document: AsyncAPIObject,
  info: OperationInfo,
  incoming: boolean,
): OperationMessage[] {
  const { defaultContentType } = document;
  const out: OperationMessage[] = [];
  const seen = new Set<string>();

  function add(items: OperationMessage[]) {
    for (const item of items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }

  function addReply(reply: OperationReply | undefined) {
    // A reply without a channel of its own is on the same connection.
    if (reply && (!reply.channel || reply.channel === info.channel)) add(reply.messages);
  }

  // Readers receive what the application sends, and a reply goes the other way.
  if ((info.action === "send") === incoming) add(info.messages);
  else addReply(info.reply);

  for (const [id, operation] of listChannelOperations(document, info.channel)) {
    if (id === info.id) continue;

    if ((operation.action === "send") === incoming)
      add(getMessages(operation.messages, info.channel, defaultContentType, incoming));
    else addReply(getReply(operation, defaultContentType));
  }

  return out;
}

/** The servers of a channel by ID, or every server of the document when the channel lists none. */
export function getServers(
  doc: AsyncAPIObject,
  channel?: ChannelObject,
): Record<string, ServerObject> {
  // The `servers` of a channel are Reference Objects, and a resolved value of the magic proxy is the same object on
  // every read.
  let selected: Set<ServerObject> | undefined;
  if (channel?.servers && channel.servers.length > 0) {
    selected = new Set();
    for (const server of channel.servers) selected.add(dereference(server));
  }

  const out: Record<string, ServerObject> = {};
  for (const [id, value] of Object.entries(doc.servers ?? {})) {
    const server = dereference(value);
    if (!selected || selected.has(server)) out[id] = server;
  }

  return out;
}

export function toRequirements(
  schemes: (SecuritySchemeObject | ReferenceObject)[] | undefined,
): SecurityRequirement[] {
  const out: SecurityRequirement[] = [];
  for (const item of schemes ?? []) {
    const scheme = dereference(item);
    out.push({ id: "$ref" in item ? getRefKey(item.$ref) : scheme.type, scheme });
  }

  return out;
}

/** The formats that the Schema UI renders: AsyncAPI, JSON Schema and OpenAPI schemas. */
const jsonSchemaFormat =
  /^application\/(?:vnd\.aai\.asyncapi|schema|vnd\.oai\.openapi)(?:\+json|\+yaml)?(?:;|$)/;

export function resolveMultiFormatSchema(
  value: MultiFormatSchemaObject | ReferenceObject | undefined,
): MessageSchema | undefined {
  const resolved = dereference(value);
  if (resolved == null) return;
  if (typeof resolved !== "object" || !("schemaFormat" in resolved)) {
    return { schema: resolved as AsyncAPISchemaObject };
  }

  const { schema, schemaFormat } = resolved;
  if (!schemaFormat || jsonSchemaFormat.test(schemaFormat)) {
    return { schema: dereference(schema) as AsyncAPISchemaObject };
  }

  // Shown as it is, without the magic proxy.
  return { schema: getRaw(dereference(schema)), schemaFormat };
}
