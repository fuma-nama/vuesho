// Copied from `packages/openapi/src/operation.tsx` of Fumadocs at `fumadocs-openapi@12.6.7`.

import { idToTitle } from "@vuesho/api-docs";
import type {
  Document,
  HttpMethods,
  MediaTypeObject,
  OperationObject,
  ParameterObject,
  PathItemObject,
  ResponseObject,
  SecuritySchemeObject,
} from "../types";
import type { DereferencedDocument } from "@vuesho/api-docs/json-schema";
import { methodKeys } from "./schema";

// It resolves the details of an operation from its document: the part of `OperationProvider` of `operation.tsx` of
// Fumadocs that needs no framework, so the Markdown of a page reads it too.

export interface OperationParameters {
  in: "path" | "query" | "header" | "cookie";
  items: OperationParameter[];
}

/** A resolved parameter, with the `name` and `in` that OpenAPI requires. */
export type OperationParameter = ParameterObject & {
  name: string;
  in: OperationParameters["in"];
};

export interface OperationSecurity {
  key: string;
  scopes: string[];
  /** `undefined` when the document doesn't define the scheme. */
  scheme?: SecuritySchemeObject;
}

export interface OperationResponse {
  status: string;
  response: ResponseObject;
  /** The resolved media types of the response. */
  content: Record<string, MediaTypeObject>;
}

export interface OperationCallback {
  name: string;
  path: string;
  method: HttpMethods;
  pathItem: PathItemObject;
  operation: OperationObject;
}

/** An operation and its resolved details, all read-only. */
export interface OperationInfo {
  type: "operation" | "webhook";
  path: string;
  method: HttpMethods;
  operation: OperationObject;
  pathItem: PathItemObject;

  title: string;
  description?: string;
  /** The resolved request body with its media types, `undefined` when there is none. */
  requestBody?: {
    description?: string;
    required?: boolean;
    content: Record<string, MediaTypeObject>;
  };
  /** The resolved parameters, the operation's over the path item's. */
  resolvedParameters: ParameterObject[];
  /** The resolved parameters grouped by location, without empty groups. */
  parameters: OperationParameters[];
  /** Alternative security requirements, always empty for webhooks. */
  security: OperationSecurity[][];
  responses: OperationResponse[];
  /** Callbacks flattened into webhook operations. */
  callbacks: OperationCallback[];
}

const parameterLocations = ["path", "query", "header", "cookie"] as const;

export function resolveOperation(
  { dereferenced, resolve }: DereferencedDocument<Document>,
  {
    type = "operation",
    path,
    method,
    operation,
    pathItem,
  }: {
    type?: "operation" | "webhook";
    path: string;
    method: HttpMethods;
    operation: OperationObject;
    pathItem: PathItemObject;
  },
): OperationInfo {
  const body = resolve(operation.requestBody);
  let requestBody: OperationInfo["requestBody"];
  if (body?.content && Object.keys(body.content).length > 0) {
    const content: Record<string, MediaTypeObject> = {};
    for (const [mediaType, item] of Object.entries(body.content)) {
      content[mediaType] = resolveMedia(resolve(item));
    }
    requestBody = { description: body.description, required: body.required, content };
  }

  // The parameters of the operation override the path item's.
  const resolvedParameters: ParameterObject[] = [];
  const keys = new Set<string>();
  for (const list of [operation.parameters, pathItem.parameters]) {
    for (const item of list ?? []) {
      const param = resolve(item);
      const key = `${param.in}:${param.name}`;
      if (keys.has(key)) continue;

      keys.add(key);
      resolvedParameters.push(param);
    }
  }
  const parameters: OperationParameters[] = [];
  for (const location of parameterLocations) {
    const items = resolvedParameters.filter(
      (param): param is OperationParameter => param.in === location && param.name !== undefined,
    );
    if (items.length > 0) parameters.push({ in: location, items });
  }

  const security: OperationSecurity[][] = [];
  if (type === "operation") {
    const schemes = dereferenced.components?.securitySchemes;
    for (const requirement of operation.security ?? dereferenced.security ?? []) {
      const entries = Object.entries(requirement);
      if (entries.length === 0) continue;
      security.push(
        entries.map(([key, scopes]) => ({ key, scopes, scheme: resolve(schemes?.[key]) })),
      );
    }
  }

  const responses: OperationResponse[] = [];
  for (const [status, item] of Object.entries(operation.responses ?? {})) {
    const response = resolve(item);
    const content: Record<string, MediaTypeObject> = {};
    for (const [mediaType, media] of Object.entries(response.content ?? {})) {
      content[mediaType] = resolveMedia(resolve(media));
    }
    responses.push({ status, response, content });
  }

  const callbacks: OperationCallback[] = [];
  for (const [name, item] of Object.entries(operation.callbacks ?? {})) {
    for (const [callbackPath, rawPathItem] of Object.entries(resolve(item))) {
      const callback = resolve(rawPathItem);
      for (const callbackMethod of methodKeys) {
        const callbackOperation = callback[callbackMethod];
        if (!callbackOperation) continue;
        callbacks.push({
          name,
          path: callbackPath,
          method: callbackMethod,
          pathItem: callback,
          operation: callbackOperation,
        });
      }
    }
  }

  return {
    type,
    path,
    method,
    operation,
    pathItem,
    title:
      operation.summary ||
      pathItem.summary ||
      (operation.operationId ? idToTitle(operation.operationId) : path),
    description: operation.description ?? pathItem.description,
    requestBody,
    resolvedParameters,
    parameters,
    security,
    responses,
    callbacks,
  };
}

/** A sequential media type with only `itemSchema` has the array of its items as its content (OpenAPI 3.2). */
function resolveMedia(media: MediaTypeObject): MediaTypeObject {
  if (media.schema || !media.itemSchema) return media;
  return { ...media, schema: { type: "array", items: media.itemSchema } };
}
