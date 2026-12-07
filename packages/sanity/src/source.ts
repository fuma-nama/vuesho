import type { PortableTextBlock } from "@portabletext/types";
import type { QueryParams, SanityClient } from "@sanity/client";
import type { Highlighter } from "vuesho/highlight";
import { createCache, type Source, type SourceFile, VueshoError } from "vuesho/config";

/** A document of a page as the source lists it: every field but its `body`. */
export interface SanityListedDocument {
  _id: string;
  _type: string;
  _createdAt?: string;
  _updatedAt?: string;
  title?: string;
  description?: string;
  slug?: { current?: string };
  [field: string]: unknown;
}

/** A document of a page, with the Portable Text of its `body`. */
export type SanityDocument = SanityListedDocument & { body?: PortableTextBlock[] };

// A symbol key, which JSON leaves out, keeps the document out of what the browser receives.
export const sanityKey: unique symbol = Symbol("vuesho:sanity");

const datasetKey: unique symbol = Symbol("vuesho:sanity-dataset");

/** The options of `createSanity()` that the plugin renders and follows the documents of a source with. */
export interface SanityDataset {
  client: SanityClient;
  preview?: { token: string };
  /**
   * With `live`, the sync tags of the last query of the published documents of each source, which tell the events of
   * the Live Content API that change them.
   */
  syncTags?: Map<object, readonly string[]>;
  highlighter?: Highlighter | false;
}

/** What the plugin reads of a page of a Sanity source, on the server. */
export interface SanityPageRef {
  /** The document as the source listed it, without its `body`. */
  document: SanityListedDocument;
  /** Fetches the whole document, once per version of the document. */
  load: () => Promise<SanityDocument>;
  /** The dataset of the document. */
  dataset: SanityDataset;
}

/** The data of a page of a Sanity source, `page.data`, which the browser receives as JSON. */
export interface SanityPageData {
  title: string;
  description?: string;
  [sanityKey]: SanityPageRef;
}

export interface SanitySourceOptions<D extends object = {}> {
  /** The folder for the pages in the site's file tree, which sets their URLs. */
  baseDir?: string;
  /**
   * Gives more page data from its document, like its tags, merged over its title and description, for a layout to read
   * from `page.data`. It's sent to the browser, so every value must be serializable.
   */
  data?: (document: SanityListedDocument) => D;
  /** Gives a page's file path, which sets its URL. @defaultValue its `slug`, with `.md` */
  generatePath?: (document: SanityListedDocument) => string;
  /**
   * How long the server keeps the pages it read, in milliseconds. The first request after that queries the documents
   * again. With 0, every request queries them. A preview queries Sanity's drafts on each request.
   *
   * @defaultValue until `revalidateLoader()`
   */
  staleTime?: number;
}

export interface CreateSanityOptions {
  /**
   * A client for the documents' project and dataset, like `createClient({ projectId, dataset, apiVersion, useCdn: true
   * })` from `@sanity/client`.
   */
  client: SanityClient;
  /** The document type of the pages, like `docs`. */
  docType: string;
  /**
   * Shows Sanity's drafts in your Studio's Presentation tool: its requests to `/api/sanity/preview` start a preview,
   * which reads the Studio's perspective, like Sanity's drafts.
   */
  preview?: {
    /** A token that reads Sanity's drafts and the secrets of the Presentation tool, like one with the Viewer role. */
    token: string;
  };
  /**
   * Updates the published pages readers have open when a document changes. Their browsers follow Sanity's Live Content
   * API and ask the `/api/sanity/live` route to query the documents again. The site's origin must be one of the
   * project's CORS origins.
   */
  live?: boolean;
  /**
   * Highlights code blocks on the server with a highlighter from `vuesho/highlight`, like `createHighlights({ themes
   * })`, instead of the site's. `false` renders plain code.
   *
   * @defaultValue the site's highlighter, which `highlight` of `markdown` of the config gives
   */
  highlighter?: Highlighter | false;
}

/** The documents of a type in Sanity, made by `createSanity()`. */
export interface SanityIntegration {
  /** Creates a dynamic content source of the documents. */
  source: <D extends object = {}>(
    options?: SanitySourceOptions<D>,
  ) => Source<{ pageData: SanityPageData & D; metaData: {} }>;
}

// As `defineLive()` of next-sanity 13.4 queries (`dist/live/conditions/react-server/index.js`): the CDN answers no copy
// that a change made stale, so a query after an event has its change.
const LIVE_QUERY = { cacheMode: "noStale" } as const;

const LIST_QUERY = '*[_type == $docType]{ ..., "body": null }';

export const PREVIEW_COOKIE = "vuesho-sanity-preview";

const MAX_KEPT_PREVIEWS = 16;

/** Reads the documents of a type in Sanity as a content source, for `sanityPlugin()` to render. */
export function createSanity({
  client,
  docType,
  preview,
  live,
  highlighter,
}: CreateSanityOptions): SanityIntegration {
  // An empty token would sign a cookie that anyone can make, so a preview would show the drafts to every reader.
  if (preview && !preview.token) {
    throw new VueshoError(
      "`preview.token` of `createSanity()` is empty: give it a token that reads Sanity's drafts, or leave `preview` out.",
    );
  }

  const syncTags = live ? new Map<object, readonly string[]>() : undefined;
  const dataset: SanityDataset = { client, preview, syncTags, highlighter };

  return {
    source<D extends object = {}>(options: SanitySourceOptions<D> = {}) {
      type SanityFile = SourceFile<{ pageData: SanityPageData & D; metaData: {} }>;
      const { baseDir, generatePath, staleTime } = options;
      const syncTagsKey = {};
      const filesByAudience = new Map<string | undefined, Map<string, SanityFile>>();

      async function read(audience: string | undefined): Promise<SanityFile[]> {
        let queryClient: SanityClient | Promise<SanityClient> = client;
        if (audience !== undefined && preview) {
          queryClient = import("./preview").then(({ parsePerspective }) =>
            client.withConfig({
              token: preview.token,
              perspective: parsePerspective(audience),
              useCdn: false,
            }),
          );
        }
        const queryOptions = audience === undefined && syncTags ? LIVE_QUERY : undefined;
        const fetch = async <R>(query: string, params: QueryParams) =>
          (await queryClient).fetch<R>(query, params, queryOptions);

        let documents: SanityListedDocument[];
        if (audience !== undefined || !syncTags) {
          documents = await fetch<SanityListedDocument[]>(LIST_QUERY, { docType });
        } else {
          const response = await client.fetch<SanityListedDocument[]>(
            LIST_QUERY,
            { docType },
            { ...LIVE_QUERY, filterResponse: false },
          );
          syncTags.set(syncTagsKey, response.syncTags ?? []);
          documents = response.result;
        }

        const files = filesByAudience.get(audience);
        const next = new Map<string, SanityFile>();

        const paths = new Map<string, string>();
        const out = documents.map((document) => {
          const key = `${document._id}:${document._updatedAt ?? JSON.stringify(document)}`;
          let file = files?.get(key);
          if (!file) {
            let path: string;
            if (generatePath) {
              path = generatePath(document);
            } else {
              const slugs = document.slug?.current?.split("/").filter((v) => v.length > 0) ?? [];
              path = slugs.length === 0 ? "index.md" : `${slugs.join("/")}.md`;
            }

            const loaded = createCache<Promise<SanityDocument>>();
            file = {
              type: "page",
              path,
              data: {
                title: typeof document.title === "string" ? document.title : document._id,
                description:
                  typeof document.description === "string" ? document.description : undefined,
                ...options.data?.(document),
                [sanityKey]: {
                  document,
                  dataset,
                  load: () =>
                    loaded([], () =>
                      fetch<SanityDocument | null>("*[_type == $docType && _id == $id][0]", {
                        docType,
                        id: document._id,
                      }).then((found) => found ?? document),
                    ),
                },
              } as SanityPageData & D,
            };
          }

          const other = paths.get(file.path);
          if (other !== undefined) {
            throw new VueshoError(
              `The Sanity documents "${other}" and "${document._id}" both have the path "${file.path}": give one of them a \`slug\`, or another path in \`generatePath\`.`,
            );
          }

          paths.set(file.path, document._id);
          next.set(key, file);
          return file;
        });

        // Deleted first, so that the audience read last is the last key of the map.
        filesByAudience.delete(audience);
        filesByAudience.set(audience, next);
        const publishedAndPreviews = MAX_KEPT_PREVIEWS + 1;
        if (filesByAudience.size > publishedAndPreviews) {
          for (const oldestAudience of filesByAudience.keys()) {
            if (oldestAudience === undefined) continue;
            filesByAudience.delete(oldestAudience);
            break;
          }
        }

        return out;
      }

      if (!preview) {
        return {
          baseDir,
          staleTime,
          [datasetKey]: dataset,
          files: () => read(undefined),
        };
      }

      return {
        baseDir,
        staleTime: ({ audience }) => (audience === undefined ? staleTime : 0),
        [datasetKey]: dataset,
        audience: {
          cookies: [PREVIEW_COOKIE],
          get: async (request) => (await import("./preview")).readPreview(request, preview.token),
        },
        files: ({ audience }) => read(audience),
      };
    },
  };
}

export const getSanityPage = (data: object): SanityPageRef | undefined =>
  (data as { [sanityKey]?: SanityPageRef })[sanityKey];

export const getSanityDataset = (source: object): SanityDataset | undefined =>
  (source as { [datasetKey]?: SanityDataset })[datasetKey];
