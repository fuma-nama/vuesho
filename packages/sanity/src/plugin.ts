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

type LinkedBody = Omit<SanityBodyProps, "code">;

/** Declares the body that the pages of the Sanity plugin have. */
export type SanityPluginTypes = { bodies: { sanity: SanityBodyProps } };

function getDatasetId({ client }: SanityDataset): string {
  const { projectId, dataset } = client.config();
  return `${projectId}/${dataset}`;
}

/**
 * Renders the pages of every Sanity source of `createSanity()`. With `preview`, `/api/sanity/preview` starts a preview
 * for the Presentation tool of the Studio and `/api/sanity/preview/disable` ends it. With `preview` or `live`, the pages
 * follow the changes of the documents.
 */
export function sanityPlugin<C extends AppShape>(): (
  site: Pick<Context<C>, "getSources">,
) => Plugin<C, SanityPluginTypes> {
  const linkedBodies = createCache<Promise<LinkedBody>>();
  const highlightedCode = createCache<Promise<SanityBodyProps["code"]>>();

  const getLinkedBody = (ctx: Context, page: AppShape["page"], ref: SanityPageRef) => {
    const lang = page.locale ?? ctx.defaultLanguage;
    return linkedBodies([ctx, ctx.getLoader(), lang, ref], async () => {
      const document = await ref.load();
      const value = (document.body ?? []) as PortableTextNode[];

      const ownDataset = getDatasetId(ref.dataset);
      const urls = new Map<string, string>();
      for (const each of ctx.getPages(lang)) {
        const other = getSanityPage(each.data);
        if (other && getDatasetId(other.dataset) === ownDataset) {
          urls.set(other.document._id, each.url);
        }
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
      const sourceKeysByDataset = new Map<SanityDataset, Set<C["source"]>>();
      for (const [key, source] of this.getSources()) {
        const dataset = getSanityDataset(source);
        if (!dataset) continue;

        let keys = sourceKeysByDataset.get(dataset);
        if (!keys) {
          keys = new Set();
          sourceKeysByDataset.set(dataset, keys);
        }
        keys.add(key);
      }

      const previews = new Map<string, PreviewDataset>();
      for (const { client, preview } of sourceKeysByDataset.keys()) {
        if (preview) {
          previews.set(`${getDatasetId({ client })}/${preview.token}`, { client, ...preview });
        }
      }

      const liveDatasets: SanityDataset[] = [];
      const eventUrls = new Set<string>();

      for (const dataset of sourceKeysByDataset.keys()) {
        if (!dataset.syncTags) continue;
        const { client } = dataset;
        liveDatasets.push(dataset);
        eventUrls.add(client.getUrl(client.getDataUrl("live/events"), false));
      }

      const events = [...eventUrls];

      if (previews.size === 0 && liveDatasets.length === 0) return;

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
        ...(previewed.length > 0 && {
          GET: async (request) =>
            (await import("./preview")).streamLiveEvents(previewed, request, this.base),
        }),
        // As the server action of `<SanityLive>` of next-sanity 13.4 (`dist/live/server-actions/index.js`), which calls
        // `revalidateTag()` with the tags of an event.
        ...(liveDatasets.length > 0 && {
          POST: async (request) => {
            // A page can't set `Sec-Fetch-Site`, nor the `Origin` of a `POST`, which the server actions of Next.js 16.4
            // compare with the host (`next/dist/server/app-render/action-handler.js`).
            const site = request.headers.get("Sec-Fetch-Site");
            const origin = request.headers.get("Origin");
            const isFromSite =
              site !== null
                ? site === "same-origin"
                : origin !== null && URL.parse(origin)?.host === new URL(request.url).host;
            if (!isFromSite) {
              return new Response("Only the pages of the site post events", { status: 403 });
            }

            // A page of another site can post JSON only after a CORS preflight, which the route never answers, while a
            // `text/plain` body needs none.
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
            if (!isEvent) {
              return new Response("Not an event of the Live Content API", { status: 400 });
            }

            const sent = new Set(tags);
            const changed = liveDatasets.filter(({ syncTags }) => {
              for (const own of syncTags!.values()) {
                if (own.some((tag) => sent.has(tag))) return true;
              }
              return false;
            });
            if (changed.length === 0) return new Response(null, { status: 204 });

            for (const dataset of changed) {
              for (const key of sourceKeysByDataset.get(dataset)!) this.invalidateLoader(key);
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

  return (site) => {
    const follows = [...site.getSources().values()].some((source) => {
      const dataset = getSanityDataset(source);
      return dataset?.preview !== undefined || dataset?.syncTags !== undefined;
    });

    return { ...plugin, theme: follows ? "@vuesho/sanity/theme/live" : "@vuesho/sanity/theme" };
  };
}
