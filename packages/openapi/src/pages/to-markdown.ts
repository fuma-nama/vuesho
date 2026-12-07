import { md } from "vuesho/client";
import { idToTitle } from "@vuesho/api-docs";
import {
  dereference,
  dereferenceBundledDocument,
  getRaw,
  stringify,
  type JsonSchema,
} from "@vuesho/api-docs/json-schema";
import { generateTypeScriptDefinitions } from "@vuesho/api-docs/json-schema/typescript";
import { resolveOperation, type OperationSecurity } from "../document/operation";
import type { Document, HttpMethods, PathItemObject } from "../types";
import type { OpenAPIPageProps } from "./builder";

export function toMarkdown(page: OpenAPIPageProps, document: Document): string {
  const doc = dereferenceBundledDocument(document);
  const { dereferenced } = doc;
  const out: string[] = [];

  function write(
    type: "operation" | "webhook",
    path: string,
    method: HttpMethods,
    pathItem: PathItemObject | undefined,
  ) {
    const operation = pathItem?.[method];
    if (!pathItem || !operation) return;

    const info = resolveOperation(doc, { type, path, method, operation, pathItem });

    const heading = page.showTitle ? "###" : "##";
    const name = toTypeName(operation.operationId ?? info.title);
    const parts: string[] = [];

    if (page.showTitle) parts.push(`## ${info.title}`);
    if (operation.deprecated) parts.push("Deprecated.");
    if (info.type === "operation") {
      parts.push(md.code(`${method.toUpperCase()} ${info.path}`));
    } else {
      parts.push(
        `A webhook: ${dereferenced.info?.title ?? "the API"} sends ${md.code(method.toUpperCase())} requests to you.`,
      );
    }
    if (page.showDescription && info.description) parts.push(info.description);

    if (info.type === "operation") {
      const servers = operation.servers ?? info.pathItem.servers ?? dereferenced.servers ?? [];
      const lines = servers.map((server) => {
        let line = `- ${md.code(String(server.url))}`;
        if (server.description) line += `: ${server.description}`;
        return line;
      });
      if (lines.length > 0) parts.push(`${heading} Servers`, lines.join("\n"));
    }

    if (info.security.length > 0) {
      const renderSchemes = (schemes: OperationSecurity[], indent = "") =>
        schemes
          .map(({ key, scopes, scheme }) => {
            let line = `${indent}- ${md.code(key)}`;
            if (scheme) {
              let type = String(scheme.type);
              if (scheme.type === "apiKey") {
                type += ` in ${scheme.in} ${md.code(String(scheme.name))}`;
              } else if (scheme.type === "http") type += ` ${scheme.scheme}`;
              else if (scheme.type === "oauth2") {
                type += ` (${Object.keys(scheme.flows ?? {}).join(", ")})`;
              } else if (scheme.type === "openIdConnect") {
                type += ` ${md.code(String(scheme.openIdConnectUrl))}`;
              }
              line += ` (${type})`;
            }
            if (scopes.length > 0) {
              line += ` with the scopes ${scopes.map((scope) => md.code(scope)).join(", ")}`;
            }
            if (scheme?.description) line += `: ${scheme.description}`;

            return line;
          })
          .join("\n");

      let list: string;
      if (info.security.length === 1) {
        const schemes = info.security[0]!;
        list = schemes.length > 1 ? `All of:\n\n${renderSchemes(schemes)}` : renderSchemes(schemes);
      } else {
        const items = info.security.map((schemes) =>
          schemes.length > 1
            ? `- All of:\n${renderSchemes(schemes, "  ")}`
            : renderSchemes(schemes),
        );
        list = `One of:\n\n${items.join("\n")}`;
      }
      parts.push(`${heading} Authorization`, list);
    }

    for (const { in: location, items } of info.parameters) {
      const lines = items.map((param) => {
        const schema = param.schema === undefined ? undefined : dereference(param.schema);
        const flags: string[] = [];
        if (schema !== undefined) {
          flags.push(md.code(stringify(param.schema as JsonSchema, { alias: true })));
        }
        if (param.required) flags.push("required");
        if (param.deprecated) flags.push("deprecated");

        let line = `- ${md.code(param.name)}`;
        if (flags.length > 0) line += ` (${flags.join(", ")})`;
        const description =
          param.description ?? (typeof schema === "object" ? schema.description : undefined);
        if (description) line += `: ${description}`;

        return line;
      });
      parts.push(`${heading} ${idToTitle(location)} Parameters`, lines.join("\n"));
    }

    if (info.requestBody) {
      const { content, description, required } = info.requestBody;
      const types: Record<string, JsonSchema> = {};
      const lines: string[] = [];
      const mediaTypes = Object.keys(content);
      for (const mediaType of mediaTypes) {
        const schema = content[mediaType]!.schema;
        if (schema === undefined) {
          lines.push(`- ${md.code(mediaType)}`);
          continue;
        }

        const typeName = `${name}RequestBody${mediaTypes.length > 1 ? toMediaSuffix(mediaType) : ""}`;
        types[typeName] = getRaw(schema) as JsonSchema;
        lines.push(`- ${md.code(mediaType)}: ${md.code(typeName)}`);
      }

      parts.push(`${heading} Request Body`);
      if (description) parts.push(description);
      if (required) parts.push("Required.");
      parts.push(lines.join("\n"));

      const code = renderTypesBlock(`${name}RequestBody`, types, {
        readOnly: false,
        writeOnly: true,
        document: doc.bundled,
      });
      if (code) parts.push(code);
    }

    if (info.responses.length > 0) {
      const types: Record<string, JsonSchema> = {};
      parts.push(`${heading} Responses`);
      for (const { status, response, content } of info.responses) {
        parts.push(`${heading}# ${status}`);
        if (response.description) parts.push(response.description);

        const mediaTypes = Object.keys(content);
        const lines: string[] = [];
        for (const mediaType of mediaTypes) {
          const schema = content[mediaType]!.schema;
          if (schema === undefined) {
            lines.push(`- ${md.code(mediaType)}`);
            continue;
          }

          const typeName = `${name}Response${toTypeName(status)}${mediaTypes.length > 1 ? toMediaSuffix(mediaType) : ""}`;
          types[typeName] = getRaw(schema) as JsonSchema;
          lines.push(`- ${md.code(mediaType)}: ${md.code(typeName)}`);
        }
        if (lines.length > 0) parts.push(lines.join("\n"));
      }

      const code = renderTypesBlock(`${name}Response`, types, {
        readOnly: true,
        writeOnly: false,
        document: doc.bundled,
      });
      if (code) parts.push(`${heading}# Types`, code);
    }

    if (info.callbacks.length > 0) {
      parts.push(`${heading} Callbacks`);
      for (const callback of info.callbacks) {
        parts.push(
          `${heading}# ${callback.name}`,
          md.code(`${callback.method.toUpperCase()} ${callback.path}`),
        );
        const title = callback.operation.summary || callback.pathItem.summary;
        if (title) parts.push(title);
        const description = callback.operation.description ?? callback.pathItem.description;
        if (description) parts.push(description);
      }
    }

    out.push(parts.join("\n\n"));
  }

  for (const item of page.operations ?? []) {
    write("operation", item.path, item.method, dereference(dereferenced.paths?.[item.path]));
  }
  for (const item of page.webhooks ?? []) {
    write("webhook", item.name, item.method, dereference(dereferenced.webhooks?.[item.name]));
  }

  return out.join("\n\n");
}

function renderTypesBlock(
  name: string,
  types: Record<string, JsonSchema>,
  { readOnly, writeOnly, document }: { readOnly: boolean; writeOnly: boolean; document: Document },
): string | undefined {
  const names = Object.keys(types);
  if (names.length === 0) return;

  let code: string | undefined;
  if (names.length === 1) {
    const [only] = names;
    code = generateTypeScriptDefinitions(types[only!]!, {
      name: only!,
      readOnly,
      writeOnly,
      document,
    });
  } else {
    const union = { $defs: types, anyOf: names.map((key) => ({ $ref: `#/$defs/${key}` })) };
    code = generateTypeScriptDefinitions(union, { name, readOnly, writeOnly, document });
  }

  if (code) return md.fence(code.trimEnd(), "ts").trim();
}

function toTypeName(id: string): string {
  return id
    .replace(/(?:^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase())
    .replace(/\W/g, "");
}

function toMediaSuffix(mediaType: string): string {
  return toTypeName(
    mediaType
      .split(";", 1)[0]!
      .split("/")
      .at(-1)!
      .replace(/[^\w]+/g, "-"),
  );
}
