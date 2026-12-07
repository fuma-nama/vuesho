import type { LinearClient, LinearDocument } from "@linear/sdk";
import type { MarkdownIt } from "markdown-it";
import { VueshoError, type Source, type SourceFile } from "vuesho/config";
import type { Highlighter } from "vuesho/highlight";
import type { MarkdownOptions } from "vuesho/markdown";
import { createMarkdown } from "./markdown";

export interface LinearDocumentNode {
  id: string;
  slugId: string;
  title: string;
  icon?: string | null;
  content?: string | null;
  url: string;
  createdAt: string;
  updatedAt: string;
  sortOrder: number;
  subDocumentSortOrder?: number | null;
  parentDocument?: { id: string } | null;
}

export interface LinearSettings {
  client: LinearClient;
  files: string;
  highlighter?: Highlighter | false;
  md: MarkdownIt;
}

export interface LinearPageRef {
  document: LinearDocumentNode;
  settings: LinearSettings;
}

// The `data` of a page is sent to the browser as JSON, which leaves out a symbol key.
const linearKey: unique symbol = Symbol("vuesho:linear");

/** The data of a page of a Linear source, `page.data`, which the browser receives as JSON. */
export interface LinearPageData {
  title: string;
  /** The emoji of the document, its icon in the sidebar. */
  icon?: string;
  linear: {
    /** The ID of the document in its URL, which stays when the document is renamed. */
    slugId: string;
    /** The URL of the document on Linear. */
    url: string;
  };
  [linearKey]: LinearPageRef;
}

export const getLinearPage = (data: object): LinearPageRef | undefined =>
  (data as { [linearKey]?: LinearPageRef })[linearKey];

const settingsKey: unique symbol = Symbol("vuesho:linear-settings");

export const getLinearSettings = (source: object): LinearSettings | undefined =>
  (source as { [settingsKey]?: LinearSettings })[settingsKey];

export interface LinearSourceOptions {
  /** The documents to publish, as a filter of the Linear API. Their sub-documents are published with them. */
  filter: LinearDocument.DocumentFilter;
  /** The folder for the pages in the site's file tree, which sets their URLs. */
  baseDir?: string;
  /**
   * How long the server keeps the documents it read, in milliseconds. The first request after that reads Linear again.
   * With 0, every request reads it.
   *
   * @defaultValue until `revalidateLoader()`
   */
  staleTime?: number;
}

export interface CreateLinearOptions {
  /** A `@linear/sdk` client, like `new LinearClient({ apiKey: process.env.LINEAR_API_KEY })`. */
  client: LinearClient;
  /**
   * The route that serves the files uploaded to Linear, which only its signed-in users can open. Sources with the same
   * path share it.
   *
   * @defaultValue `{ path: "/linear-files" }`
   */
  files?: { path?: string };
  /**
   * Highlights code blocks on the server with a highlighter from `vuesho/highlight`, like `createHighlights({ themes
   * })`, instead of the site's. `false` renders plain code.
   *
   * @defaultValue the site's highlighter, which `highlight` of `markdown` of the config gives
   */
  highlighter?: Highlighter | false;
  /** markdown-it plugins for the Markdown of the documents, like those of `markdown.markdownItPlugins` of the config. */
  markdownItPlugins?: MarkdownOptions["markdownItPlugins"];
}

/** A workspace of Linear, made by `createLinear()`. */
export interface LinearIntegration {
  /** Creates a dynamic content source of the documents that `filter` matches. */
  source: (options: LinearSourceOptions) => Source<{
    pageData: LinearPageData;
    metaData: { pages: string[] };
  }>;
}

interface DocumentsQuery {
  documents: {
    nodes: LinearDocumentNode[];
    pageInfo: { hasNextPage: boolean; endCursor?: string | null };
  };
}

const documentsQuery = `query VueshoDocuments($filter: DocumentFilter, $after: String) {
  documents(filter: $filter, after: $after, first: 100) {
    nodes { id slugId title icon content url createdAt updatedAt sortOrder subDocumentSortOrder parentDocument { id } }
    pageInfo { hasNextPage endCursor }
  }
}`;

const MAX_DEPTH = 5;

async function fetchDocuments(client: LinearClient, filter: LinearDocument.DocumentFilter) {
  const or = [filter];
  for (let depth = 1; depth < MAX_DEPTH; depth++) or.push({ parentDocument: or[depth - 1] });

  const documents: LinearDocumentNode[] = [];
  let after: string | undefined;
  do {
    const { data } = await client.client.rawRequest<
      DocumentsQuery,
      { filter: LinearDocument.DocumentFilter; after?: string }
    >(documentsQuery, { filter: { or }, after });
    if (!data) throw new VueshoError("Linear answered the query of the documents without data.");

    documents.push(...data.documents.nodes);
    const { hasNextPage, endCursor } = data.documents.pageInfo;
    after = hasNextPage ? (endCursor ?? undefined) : undefined;
  } while (after);

  return documents;
}

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replaceAll(/^-|-$/g, "");
}

function toFiles(documents: LinearDocumentNode[], settings: LinearSettings) {
  const ids = new Set<string>();
  for (const document of documents) ids.add(document.id);

  const children = new Map<string | undefined, LinearDocumentNode[]>();
  for (const document of documents) {
    const parent = document.parentDocument?.id;
    const key = parent && ids.has(parent) ? parent : undefined;
    const list = children.get(key);
    if (list) list.push(document);
    else children.set(key, [document]);
  }

  const files: SourceFile<{ pageData: LinearPageData; metaData: { pages: string[] } }>[] = [];
  const place = (list: LinearDocumentNode[], dir: string, nested: boolean) => {
    const order = (document: LinearDocumentNode) =>
      nested ? (document.subDocumentSortOrder ?? document.sortOrder) : document.sortOrder;
    list.sort((a, b) => order(a) - order(b));

    const names: string[] = [];
    for (const document of list) {
      let name = slugify(document.title) || document.slugId;
      while (names.includes(name) || (nested && name === "index")) {
        name = `${name}-${document.slugId}`;
      }
      names.push(name);

      const folder = dir ? `${dir}/${name}` : name;
      const subDocuments = children.get(document.id);
      const data: LinearPageData = {
        title: document.title || document.slugId,
        linear: { slugId: document.slugId, url: document.url },
        [linearKey]: { document, settings },
      };
      if (document.icon && /\p{Extended_Pictographic}/u.test(document.icon)) {
        data.icon = document.icon;
      }
      files.push({
        type: "page",
        path: subDocuments ? `${folder}/index.md` : `${folder}.md`,
        data,
      });

      if (subDocuments) place(subDocuments, folder, true);
    }

    files.push({
      type: "meta",
      path: dir ? `${dir}/meta.json` : "meta.json",
      data: { pages: names },
    });
  };

  place(children.get(undefined) ?? [], "", false);
  return files;
}

/** Reads the documents of a Linear workspace as a content source, for `linearPlugin()` to render. */
export function createLinear({
  client,
  files = {},
  highlighter,
  markdownItPlugins,
}: CreateLinearOptions): LinearIntegration {
  const settings: LinearSettings = {
    client,
    files: (files.path ?? "/linear-files").replace(/\/+$/, ""),
    highlighter,
    md: createMarkdown(markdownItPlugins),
  };

  return {
    source({ filter, baseDir, staleTime }) {
      const source = {
        baseDir,
        staleTime,
        files: async () => toFiles(await fetchDocuments(client, filter), settings),
        [settingsKey]: settings,
      };
      return source;
    },
  };
}
