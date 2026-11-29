// Copied from `packages/openapi/src/utils/pages/builder.ts` of Fumadocs at `fumadocs-openapi@12.6.7`.

import type { Document, HttpMethods, OperationObject, PathItemObject, TagObject } from "../types";
import { getTagDisplayName, methodKeys } from "../document/schema";
import { idToTitle } from "@vuesho/api-docs";
import {
  dereference,
  dereferenceBundledDocument,
  type DereferencedShallow,
} from "@vuesho/api-docs/json-schema";

interface BaseEntry {
  path: string;
  schemaId: string;
  info: {
    title: string;
    description?: string;
    deprecated?: boolean;
  };
}

export interface OperationOutput extends BaseEntry {
  type: "operation";
  item: OperationItem;
}

export interface WebhookOutput extends BaseEntry {
  type: "webhook";
  item: WebhookItem;
}

export interface PageOutput extends BaseEntry {
  type: "page";
  operations: OperationItem[];
  webhooks: WebhookItem[];
  /** The tag the page is generated from, if any. */
  tag?: TagObject;
}

export interface OutputGroup extends BaseEntry {
  type: "group";
  entries: OutputEntry[];
  /** The tag the group is generated from, if any. */
  tag?: TagObject;
}

export interface WebhookItem {
  /**
   * The name of the webhook in `webhooks`.
   */
  name: string;
  method: HttpMethods;
}

export interface OperationItem {
  /**
   * The path of the operation in `paths`.
   */
  path: string;
  method: HttpMethods;
}

export type OutputEntry = PageOutput | OperationOutput | WebhookOutput | OutputGroup;

export interface PagesBuilderConfig {
  toPages: (builder: PagesBuilder) => void;
}

export interface PagesBuilder {
  /**
   * The ID of the document in `input` of the OpenAPI server.
   */
  id: string;
  /** The bundled OpenAPI document, with its references not resolved. */
  document: Document;
  dereferenceShallow: <T>(schema: T) => DereferencedShallow<T>;
  /**
   * Adds an output entry.
   */
  create: (entry: OutputEntry) => void;

  /**
   * Gives the file path of an operation path, for the paths of the output.
   */
  routePathToFilePath: (path: string) => string;

  /**
   * Extracts the operations and webhooks of the document for rendering.
   */
  extract: () => ExtractedInfo;
  fromExtractedWebhook: (item: WebhookItem) =>
    | {
        get displayName(): string;
        pathItem: PathItemObject;
        operation: OperationObject;
      }
    | undefined;
  fromExtractedOperation: (item: OperationItem) =>
    | {
        get displayName(): string;
        pathItem: PathItemObject;
        operation: OperationObject;
      }
    | undefined;
  fromTag: (tag: TagObject) => {
    get displayName(): string;
  };
  fromTagName: (tag: string) =>
    | {
        info: TagObject;
        get displayName(): string;
      }
    | undefined;
}

interface ExtractedInfo {
  webhooks: (WebhookItem & { tags?: string[] })[];
  operations: (OperationItem & {
    tags?: string[];
  })[];
}

export function fromSchema(
  schemaId: string,
  bundled: Document,
  config: PagesBuilderConfig,
): OutputEntry[] {
  const files: OutputEntry[] = [];
  const { toPages } = config;
  // The magic proxy of the document is shared with its pages, and `dereferenceShallow` resolves its references lazily.
  const document = dereferenceBundledDocument(bundled).dereferenced;

  toPages({
    id: schemaId,
    document,
    dereferenceShallow: (s) => dereference(s),
    create(entry) {
      files.push(entry);
    },
    extract() {
      const result: ExtractedInfo = { webhooks: [], operations: [] };

      for (const [path, item] of Object.entries(document.paths ?? {})) {
        const pathItem = dereference(item);
        for (const method of methodKeys) {
          const operation = pathItem?.[method];
          if (operation) result.operations.push({ method, path, tags: operation.tags });
        }
      }

      for (const [name, item] of Object.entries(document.webhooks ?? {})) {
        const pathItem = dereference(item);
        for (const method of methodKeys) {
          const operation = pathItem?.[method];
          if (operation) result.webhooks.push({ method, name, tags: operation.tags });
        }
      }

      return result;
    },
    routePathToFilePath(path) {
      return path
        .toLowerCase()
        .replaceAll(".", "-")
        .split("/")
        .flatMap((v) => {
          if (v.startsWith("{") && v.endsWith("}")) return v.slice(1, -1);
          if (v.length === 0) return [];
          return v;
        })
        .join("/");
    },
    fromExtractedWebhook(item) {
      const pathItem = dereference(document.webhooks?.[item.name]);
      if (!pathItem) return;
      const operation = pathItem?.[item.method];
      if (!operation) return;
      return {
        pathItem,
        operation,
        get displayName() {
          return operation.summary || pathItem.summary || idToTitle(item.name);
        },
      };
    },
    fromExtractedOperation(item) {
      const pathItem = dereference(document.paths?.[item.path]);
      if (!pathItem) return;
      const operation = pathItem?.[item.method];
      if (!operation) return;
      return {
        pathItem,
        operation,
        get displayName() {
          return (
            operation.summary ||
            pathItem.summary ||
            (operation.operationId ? idToTitle(operation.operationId) : item.path)
          );
        },
      };
    },
    fromTag(tag) {
      return {
        get displayName() {
          return getTagDisplayName(tag);
        },
      };
    },
    fromTagName(name) {
      const tag = document.tags?.find((item) => item.name === name);
      if (!tag) return;

      return {
        info: tag,
        ...this.fromTag(tag),
      };
    },
  });

  return files;
}

/** The props of the body of a page, which the component of the theme receives. */
export interface OpenAPIPageProps {
  /** The ID of the document in `input`. */
  document: string;
  /**
   * The key in `createSite()` of the source whose pages have the document, which a page component in Markdown needs on
   * a site of several sources.
   */
  source?: string;
  /** Renders each operation's title as a heading. */
  showTitle?: boolean;
  /** Renders each operation's description as Markdown. */
  showDescription?: boolean;

  /** The document's API operations to render on this page. */
  operations?: OperationItem[];

  /** The document's webhooks to render on this page. */
  webhooks?: WebhookItem[];
}

/**
 * The props of the body of the page of an entry. An item keeps only what names it, since the builder's items carry more,
 * like their tags.
 */
export function getPageProps(
  entry: PageOutput | OperationOutput | WebhookOutput,
): OpenAPIPageProps {
  const pickOperationItem = ({ path, method }: OperationItem): OperationItem => ({ path, method });
  const pickWebhookItem = ({ name, method }: WebhookItem): WebhookItem => ({ name, method });
  const document = entry.schemaId;
  if (entry.type === "operation") {
    return { document, operations: [pickOperationItem(entry.item)], showDescription: true };
  }
  if (entry.type === "webhook") {
    return { document, webhooks: [pickWebhookItem(entry.item)], showDescription: true };
  }
  return {
    document,
    operations: entry.operations.map(pickOperationItem),
    webhooks: entry.webhooks.map(pickWebhookItem),
    showTitle: true,
    showDescription: true,
  };
}
