import type { PortableTextBlock } from "@portabletext/types";
import { createCache, type AppShape, type Context, type Plugin } from "vuesho/config";
import type { HighlightedCode } from "vuesho/highlight";
import {
  resolveImage,
  portableTextToMarkdown,
  toStructuredData,
  toTableOfContents,
  walkNodes,
  type PortableTextNode,
  type SanityImages,
} from "./portable-text";
import { getSanityDataset, getSanityPage, type SanityDataset, type SanityPageRef } from "./source";
import { LIVE_DATA, LIVE_ROUTE, type LiveData } from "./live";
import type { PreviewDataset } from "./preview";

/** The props of the body of a Sanity page, which the component `bodies.sanity` of the theme receives. */
export interface SanityBodyProps {
  /** The Portable Text of the `body` of the document, as the Sanity API gives it. */
  value: PortableTextBlock[];
  /** The highlighted code blocks, by their `_key`. */
  code: Record<string, HighlightedCode>;
  /** The URLs of the images on the Sanity CDN, by their `_key`. */
  images: SanityImages;
  /**
   * The URLs of the pages that the marks reference, like an internal link to another document of the site, by their
   * `_key`.
   */
  links: Record<string, string>;
}

/** The body of a page without its highlighted code, which the Markdown of the page reads too. */
type LinkedBody = Omit<SanityBodyProps, "code">;

/** Declares the body that the pages of the Sanity plugin have. */
export type SanityPluginTypes = { bodies: { sanity: SanityBodyProps } };

/** The project and the dataset of the client of a dataset, which the IDs of its documents are unique in. */
function getDatasetId({ client }: SanityDataset): string {
  const { projectId, dataset } = client.config();
  return `${projectId}/${dataset}`;
}

/**
 * Renders the pages of every Sanity source of `createSanity()`: the Portable Text of their `body`, with the components
 * of the theme `@vuesho/sanity/theme`, and their table of contents, search index, Markdown and dates. When a source has
 * `preview`, the route `/api/sanity/preview` starts a preview for the Presentation tool of its Studio,
 * `/api/sanity/preview/disable` ends it, and `/api/sanity/live` tells the pages of a preview when a document changes.
 * When a source has `live`, the published pages follow its changes too, through the same route. Only then do the pages
 * load the theme `@vuesho/sanity/theme/live`, which follows them, so the plugin is created from the sources of the site.
 */
export function sanityPlugin<C extends AppShape>(): (
  site: Pick<Context<C>, "getSources">,
) => Plugin<C, SanityPluginTypes> {
  /**
   * The bodies with the URLs of their images and of the pages their marks reference, by the pages of their language:
   * `getLoader()` is a new object at each read of the source, while a page keeps its page ref until its document
   * changes. A page without a translation has the page ref of its fallback, so the language is a key too.
   */
  const linkedBodies = createCache<Promise<LinkedBody>>();
  /** The highlighted code of each document, with the highlighter of a start of the site, in every language. */
  const highlightedCode = createCache<Promise<SanityBodyProps["code"]>>();

  const getLinkedBody = (ctx: Context, page: AppShape["page"], ref: SanityPageRef) => {
    // The language the page renders in.
    const lang = page.locale ?? ctx.defaultLanguage;
    return linkedBodies([ctx, ctx.getLoader(), lang, ref], async () => {
      const document = await ref.load();
      const value = (document.body ?? []) as PortableTextNode[];

      // A reference leads to a document of its own dataset.
      const ownDataset = getDatasetId(ref.dataset);
      const urls = new Map<string, string>();
      for (const each of ctx.getPages(lang)) {
        const other = getSanityPage(each.data);
        if (other && getDatasetId(other.dataset) === ownDataset)
          urls.set(other.document._id, each.url);
      }

      const config = ref.dataset.client.config();
      const images: SanityImages = {};
      const links: Record<string, string> = {};
      walkNodes(value, (node) => {
        const record = node as Record<string, any>;
        if (node._type === "image" && node._key && typeof record.asset?._ref === "string") {
          const image = resolveImage(record.asset._ref, config);
          if (image) images[node._key] = image;
        }

        for (const def of (record.markDefs ?? []) as Record<string, any>[]) {
          const url = typeof def.reference?._ref === "string" && urls.get(def.reference._ref);
          if (url && typeof def._key === "string") links[def._key] = url;
        }
      });

      return { value: value as PortableTextBlock[], images, links };
    });
  };

  const plugin: Plugin<C, SanityPluginTypes> = {
    name: "sanity",
    routes({ createApi, createDataRoute }) {
      // The keys of the sources of each dataset, also of one without a published document yet.
      const datasets = new Map<SanityDataset, Set<C["source"]>>();
      for (const [key, source] of this.getSources()) {
        const dataset = getSanityDataset(source);
        if (!dataset) continue;

        let keys = datasets.get(dataset);
        if (!keys) {
          keys = new Set();
          datasets.set(dataset, keys);
        }
        keys.add(key);
      }

      // A dataset that two sources read with one token is checked once.
      const previews = new Map<string, PreviewDataset>();
      for (const { client, preview } of datasets.keys()) {
        if (preview) {
          previews.set(`${getDatasetId({ client })}/${preview.token}`, { client, ...preview });
        }
      }

      const live: SanityDataset[] = [];
      // The streams of the Live Content API that the published pages follow in the browser, one per dataset with `live`.
      const eventUrls = new Set<string>();

      for (const dataset of datasets.keys()) {
        if (!dataset.syncTags) continue;
        const { client } = dataset;
        live.push(dataset);
        eventUrls.add(client.getUrl(client.getDataUrl("live/events"), false));
      }

      const events = [...eventUrls];

      if (previews.size === 0 && live.length === 0) return;

      createDataRoute({
        path: LIVE_DATA,
        shared: true,
        load: (): LiveData => (events.length > 0 ? { events } : {}),
      });

      const previewed = [...previews.values()];
      if (previewed.length > 0) {
        createApi({
          path: "/api/sanity/preview",
          GET: async (request) =>
            (await import("./preview")).enablePreview(previewed, request, this.base),
        });
        createApi({
          path: "/api/sanity/preview/disable",
          GET: async (request) => (await import("./preview")).disablePreview(request, this.base),
        });
      }

      createApi({
        path: LIVE_ROUTE,
        // The pages of a preview follow the drafts with a `GET`, whose stream the server reads with the token of the
        // preview.
        ...(previewed.length > 0 && {
          GET: async (request) =>
            (await import("./preview")).streamLiveEvents(previewed, request, this.base),
        }),
        /**
         * A published page follows the changes in the browser, from the Live Content API, and posts the tags of each
         * event here, as the server action of `<SanityLive>` of next-sanity takes the tags of an event and calls
         * `revalidateTag()` with them (`dist/live/server-actions/index.js` of next-sanity 13.4): the server keeps no
         * connection per reader. An event whose tags match none of the sync tags of the published documents changes
         * nothing of the site, which a `204` tells. Another one marks the sources of the documents it changes stale,
         * and a `200` tells the page to load itself again, which reads them.
         */
        ...(live.length > 0 && {
          POST: async (request) => {
            // A request comes from a page of the site by the headers that a browser sets and a page can't:
            // `Sec-Fetch-Site`, or else the `Origin` that a browser sends with a `POST`, whose host the server actions of
            // Next.js compare with the host of the request (`next/dist/server/app-render/action-handler.js` of Next.js
            // 16.4).
            const site = request.headers.get("Sec-Fetch-Site");
            const origin = request.headers.get("Origin");
            const isFromSite =
              site !== null
                ? site === "same-origin"
                : origin !== null && URL.parse(origin)?.host === new URL(request.url).host;
            if (!isFromSite) {
              return new Response("Only the pages of the site post events", { status: 403 });
            }

            // The tags of the event. The body is JSON, which a page of another site can post only after a CORS
            // preflight that the route never answers, while a `text/plain` body would need none.
            const type = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
            const body: unknown =
              type === "application/json" ? await request.json().catch(() => undefined) : undefined;
            const tags =
              typeof body === "object" && body !== null
                ? (body as { tags?: unknown }).tags
                : undefined;
            // The Live Content API batches at most 1,000 tags in a message.
            const isEvent =
              Array.isArray(tags) &&
              tags.length > 0 &&
              tags.length <= 1000 &&
              tags.every((tag) => typeof tag === "string" && tag.length <= 256);
            if (!isEvent)
              return new Response("Not an event of the Live Content API", { status: 400 });

            const sent = new Set(tags);
            const changed = live.filter(({ syncTags }) => {
              for (const own of syncTags!.values())
                if (own.some((tag) => sent.has(tag))) return true;
              return false;
            });
            if (changed.length === 0) return new Response(null, { status: 204 });

            // Only the sources of the changed datasets are read again, also one whose first document was published.
            for (const dataset of changed) {
              for (const key of datasets.get(dataset)!) this.invalidateLoader(key);
            }

            return new Response(null, { status: 200 });
          },
        }),
      });
    },
    async getPageBody(page) {
      const ref = getSanityPage(page.data);
      if (!ref) return;

      const [body, code] = await Promise.all([
        getLinkedBody(this, page, ref),
        highlightedCode([this, ref], async () => {
          const code: SanityBodyProps["code"] = {};
          const { highlighter } = ref.dataset;
          if (highlighter === false) return code;

          const blocks: { _key: string; code?: unknown; language?: unknown }[] = [];
          walkNodes((await ref.load()).body ?? [], (node) => {
            if (node._type === "code" && node._key) blocks.push(node as (typeof blocks)[number]);
          });
          if (blocks.length === 0) return code;

          const { highlightCode } = await import("vuesho/highlight");
          await Promise.all(
            blocks.map(async (block) => {
              code[block._key] = await highlightCode(String(block.code ?? ""), {
                lang: String(block.language ?? "text"),
                highlighter: highlighter || undefined,
              });
            }),
          );

          return code;
        }),
      ]);
      return { type: "sanity", props: { ...body, code } };
    },
    async getPageToc({ data }) {
      const ref = getSanityPage(data);
      if (ref) return toTableOfContents((await ref.load()).body ?? []);
    },
    async getPageStructuredData({ data }) {
      const ref = getSanityPage(data);
      if (ref) return toStructuredData((await ref.load()).body ?? []);
    },
    async getPageText(page) {
      const ref = getSanityPage(page.data);
      if (!ref) return;

      const { value, images, links } = await getLinkedBody(this, page, ref);
      return portableTextToMarkdown(value, {
        images,
        links,
        withBase: (path) => this.addBasePath(path),
      });
    },
    getPageCreatedAt({ data }) {
      const created = getSanityPage(data)?.document._createdAt;
      if (created) return new Date(created);
    },
    getPageLastModified({ data }) {
      const updated = getSanityPage(data)?.document._updatedAt;
      if (updated) return new Date(updated);
    },
  };

  // A site with a dataset of `preview` or `live` follows the changes of the documents on every page, which loads the code
  // of the streams only when it follows one, and another site loads none of it.
  return (site) => {
    const follows = [...site.getSources().values()].some((source) => {
      const dataset = getSanityDataset(source);
      return dataset?.preview !== undefined || dataset?.syncTags !== undefined;
    });

    return { ...plugin, theme: follows ? "@vuesho/sanity/theme/live" : "@vuesho/sanity/theme" };
  };
}
