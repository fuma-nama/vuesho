// Copied from `packages/asyncapi/src/utils/pages/to-markdown.ts` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import { md } from "vuesho/client";
import { idToTitle } from "@vuesho/api-docs";
import {
  dereference,
  dereferenceBundledDocument,
  getRaw,
  type JsonSchema,
} from "@vuesho/api-docs/json-schema";
import { generateTypeScriptDefinitions } from "@vuesho/api-docs/json-schema/typescript";
import {
  getServers,
  resolveOperation,
  toRequirements,
  type OperationMessage,
} from "../document/schema";
import { resolveServerUrl } from "../document/server-url";
import type {
  AsyncAPIObject,
  ReferenceObject,
  SecuritySchemeObject,
  WsChannelBinding,
} from "../types";
import type { AsyncAPIPageProps } from "./builder";

/**
 * Writes the operations of a page in Markdown, for LLMs: what the body of the page shows, with the payloads and headers
 * of messages as TypeScript types. The title and the description of the page go above it.
 */
export function toMarkdown(page: AsyncAPIPageProps, document: AsyncAPIObject): string {
  const doc = dereferenceBundledDocument(document).dereferenced;
  // Operations have their own headings when the page shows titles.
  const heading = page.showTitle ? "###" : "##";
  const out: string[] = [];

  for (const item of page.operations ?? []) {
    const info = resolveOperation(doc, item.id);
    if (!info) continue;
    const { operation, channel } = info;
    const name = toTypeName(item.id);
    /** The schemas of the operation, declared as TypeScript types at the end. */
    const types: Record<string, JsonSchema> = {};
    const payloads: { $ref: string }[] = [];

    if (page.showTitle) {
      out.push(`## ${info.title}`);
      if (operation.description) out.push(operation.description);
    } else if (page.showDescription && operation.description) {
      // The page has no description of its own when the body shows it.
      out.push(operation.description);
    }
    if (channel.description && channel.description !== operation.description)
      out.push(channel.description);

    out.push(
      operation.action === "send"
        ? `${doc.info.title} sends these messages to you.`
        : `You send these messages to ${doc.info.title}.`,
    );
    if (channel.address) out.push(`Address: ${md.code(channel.address)}`);

    const servers = Object.entries(getServers(doc, channel));
    let lines: string[] = [];
    for (const [id, server] of servers) {
      lines.push(
        `- ${md.code(resolveServerUrl(server, {}))} (${server.title ?? idToTitle(id)}, ${server.protocol})`,
      );
    }
    if (lines.length > 0) out.push(`${heading} Servers`, lines.join("\n"));

    const security: string[] = [];
    for (const [id, server] of servers) {
      if (!server.security || server.security.length === 0) continue;
      security.push(`Connecting to ${md.code(id)} takes one of:\n\n${schemeList(server.security)}`);
    }
    // Traits often repeat the security of the servers.
    const ofServers =
      servers.length > 0 &&
      servers.every(([, server]) => isSameList(server.security, operation.security));
    if (operation.security && operation.security.length > 0 && !ofServers) {
      security.push(`The operation takes one of:\n\n${schemeList(operation.security)}`);
    }
    if (security.length > 0) out.push(`${heading} Authorization`, ...security);

    lines = [];
    for (const { name: key, parameter } of info.parameters) {
      let notes = parameter.description ?? "";
      // A sentence after a description without its own period would run into it.
      if (notes && !/[.!?]$/.test(notes)) notes += ".";
      if (parameter.enum)
        notes += ` One of ${parameter.enum.map((value) => md.code(value)).join(", ")}.`;
      if (parameter.default) notes += ` Defaults to ${md.code(parameter.default)}.`;
      notes = notes.trimStart();
      lines.push(notes ? `- ${md.code(key)}: ${notes}` : `- ${md.code(key)}`);
    }
    if (lines.length > 0) out.push(`${heading} Address Parameters`, lines.join("\n"));

    const ws = dereference(dereference(channel.bindings)?.ws) as WsChannelBinding | undefined;
    if (ws?.query) {
      types[`${name}Query`] = getRaw(dereference(ws.query)) as JsonSchema;
      out.push(
        `${heading} Query Parameters`,
        `The query of connection URL: ${md.code(`${name}Query`)}`,
      );
    }

    /** The messages of a reply go the other way, so they aren't in the union of the operation. */
    function messages(items: OperationMessage[], reply = false) {
      for (const item of items) {
        const { message, contentType } = item;
        const typeName = toTypeName(item.id);

        out.push(`${heading}# ${item.name}`);
        if (message.summary) out.push(message.summary);
        if (message.description) out.push(message.description);
        if (contentType) out.push(`Content type: ${md.code(contentType)}`);
        for (const [label, schema] of [
          ["Payload", item.payload],
          ["Headers", item.headers],
        ] as const) {
          if (!schema) continue;
          if (schema.schemaFormat !== undefined) {
            out.push(`${label} (${md.code(schema.schemaFormat)}):`, toCodeBlock(schema.schema));
          } else {
            types[typeName + label] = getRaw(schema.schema) as JsonSchema;
            if (label === "Payload" && !reply)
              payloads.push({ $ref: `#/$defs/${typeName}${label}` });
            out.push(`${label}: ${md.code(`${typeName}${label}`)}`);
          }
        }

        const example = item.examples[0];
        if (example?.payload !== undefined)
          out.push("Example payload:", toCodeBlock(example.payload));
      }
    }

    if (info.messages.length > 0) {
      out.push(`${heading} Messages`);
      messages(info.messages);
    }

    if (info.reply) {
      const { address, channel: replyChannel } = info.reply;

      out.push(`${heading} Reply`);
      if (address) out.push(`Sent to the address at ${md.code(address.location)} of the request.`);
      else if (replyChannel?.address) out.push(`Sent to ${md.code(replyChannel.address)}.`);
      messages(info.reply.messages, true);
    }

    // One block declares the shared types once: the payloads of the operation are the root and the rest are in
    // `$defs`, and the types of both ways keep the properties of both.
    const code =
      Object.keys(types).length > 0 &&
      generateTypeScriptDefinitions(
        { $defs: types, anyOf: payloads.length > 0 ? payloads : undefined },
        { name: `${name}Message`, readOnly: true, writeOnly: true, document },
      );
    if (code) out.push(`${heading} Types`, md.fence(code.trimEnd(), "ts").trim());
  }

  return out.join("\n\n");
}

/**
 * The name of the types of a message, like `PlanetCreated` for `planet.created`. Every word of the ID counts, since two
 * messages of one operation can share the last, like `user.created` and `order.created`.
 */
function toTypeName(id: string): string {
  let name = "";
  for (const word of id.split(/[^A-Za-z0-9]+/))
    name += word.charAt(0).toUpperCase() + word.slice(1);
  return name;
}

function isSameList(a: unknown[] | undefined, b: unknown[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (dereference(a[i]) !== dereference(b[i])) return false;
  return true;
}

function schemeList(schemes: (SecuritySchemeObject | ReferenceObject)[]): string {
  let out = "";
  for (const { id, scheme } of toRequirements(schemes)) {
    let type: string = scheme.type;
    if (scheme.type === "httpApiKey")
      type += ` in ${scheme.in}${scheme.name ? ` ${md.code(scheme.name)}` : ""}`;
    else if (scheme.type === "apiKey") type += ` in ${scheme.in}`;
    else if (scheme.type === "http") type += ` ${scheme.scheme}`;
    out += `${out && "\n"}- ${md.code(id)} (${type})${scheme.description ? `: ${scheme.description}` : ""}`;
  }

  return out;
}

/** A schema or an example as a code block. References are kept, since a resolved schema can be recursive. */
function toCodeBlock(value: unknown): string {
  return (
    typeof value === "string"
      ? md.fence(value)
      : md.fence(JSON.stringify(getRaw(value), null, 2), "json")
  ).trim();
}
