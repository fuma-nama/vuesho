// Copied from `packages/asyncapi/src/utils/pages/builder.ts` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import {
  dereference,
  dereferenceBundledDocument,
  type DereferencedShallow,
} from "@vuesho/api-docs/json-schema";
import type { AsyncAPIObject, TagObject } from "../types";

interface BaseEntry {
  path: string;
  schemaId: string;
  info: {
    title: string;
    description?: string;
  };
}

export interface OperationOutput extends BaseEntry {
  type: "operation";
  item: OperationItem;
}

export interface PageOutput extends BaseEntry {
  type: "page";
  operations: OperationItem[];
  /** The tag the page is generated from, if any. */
  tag?: TagObject;
}

export interface OutputGroup extends BaseEntry {
  type: "group";
  entries: OutputEntry[];
  /** The tag the group is generated from, if any. */
  tag?: TagObject;
}

export interface OperationItem {
  /** The ID of the operation in `operations`. */
  id: string;
  /** The action of the operation. */
  action: "send" | "receive";
}

export type OutputEntry = PageOutput | OperationOutput | OutputGroup;

export interface PagesBuilderConfig {
  toPages: (builder: PagesBuilder) => void;
}

export interface PagesBuilder {
  /** The ID of the document in `input` of `createAsyncAPI()`. */
  id: string;
  /** The AsyncAPI document, whose references `dereferenceShallow` resolves. */
  document: AsyncAPIObject;
  dereferenceShallow: <T>(schema: T) => DereferencedShallow<T>;
  /** Adds an output entry. */
  create: (entry: OutputEntry) => void;
  /** Gives the file path of an address or an ID, for the paths of the output. */
  routePathToFilePath: (path: string) => string;
}

export function fromSchema(
  schemaId: string,
  bundled: AsyncAPIObject,
  { toPages }: PagesBuilderConfig,
): OutputEntry[] {
  const files: OutputEntry[] = [];

  toPages({
    id: schemaId,
    // The magic proxy of the document is shared with its pages, and `dereferenceShallow` resolves its references lazily.
    document: dereferenceBundledDocument(bundled).dereferenced,
    dereferenceShallow: dereference,
    create(entry) {
      files.push(entry);
    },
    routePathToFilePath(route) {
      const out: string[] = [];
      for (const segment of route.toLowerCase().replaceAll(".", "-").split("/")) {
        if (segment.startsWith("{") && segment.endsWith("}")) out.push(segment.slice(1, -1));
        else if (segment.length > 0) out.push(segment);
      }

      return out.join("/");
    },
  });

  return files;
}

/** The props of the body of a page, which the component of the theme receives. */
export interface AsyncAPIPageProps {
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
  /** The document's operations to render on this page. */
  operations?: OperationItem[];
}

/**
 * The props of the body of the page of an entry. An operation keeps only what names it, since the builder's items carry
 * more, like their tags.
 */
export function getPageProps(entry: PageOutput | OperationOutput): AsyncAPIPageProps {
  const pickOperationItem = ({ id, action }: OperationItem): OperationItem => ({ id, action });
  const document = entry.schemaId;
  if (entry.type === "operation") {
    return { document, operations: [pickOperationItem(entry.item)], showDescription: true };
  }
  return {
    document,
    operations: entry.operations.map(pickOperationItem),
    showTitle: true,
    showDescription: true,
  };
}
