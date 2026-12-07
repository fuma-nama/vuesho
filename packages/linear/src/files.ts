import {
  createCache,
  VueshoError,
  type ApiRoute,
  type AppShape,
  type Context,
} from "vuesho/config";
import { uploadUrls } from "./markdown";
import {
  getLinearPage,
  getLinearSettings,
  type LinearDocumentNode,
  type LinearPageRef,
} from "./source";

const documentQuery = `query VueshoDocument($id: String!) {
  document(id: $id) { content }
}`;

const SIGNED_FOR = 3600;

// A static host serves a file with the media type of its extension, and the paths of Linear's uploads have none.
const EXTENSIONS: Readonly<Record<string, string>> = {
  "image/apng": ".apng",
  "image/avif": ".avif",
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/svg+xml": ".svg",
  "image/webp": ".webp",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "application/json": ".json",
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "text/csv": ".csv",
  "text/plain": ".txt",
};

interface FetchedFile {
  type: string | null;
  extension: string;
  body?: ArrayBuffer;
}

export interface LinearFiles {
  getPath: (ref: LinearPageRef, upload: string) => Promise<string>;
  route: ApiRoute<`${string}/[...path]`>;
}

export function createLinearFiles(ctx: Context, path: string): LinearFiles {
  const sources: AppShape["source"][] = [];
  for (const [key, source] of ctx.getSources()) {
    if (getLinearSettings(source)?.files === path) sources.push(key);
  }
  const render = ctx.getContentRender(sources);

  const uploads = createCache<Map<string, LinearPageRef>>();
  const listUploads = () =>
    uploads([ctx.getLoader()], () => {
      const out = new Map<string, LinearPageRef>();
      for (const page of ctx.getPages()) {
        const ref = getLinearPage(page.data);
        if (ref?.settings.files !== path) continue;

        for (const match of (ref.document.content ?? "").matchAll(uploadUrls)) {
          out.set(match[1]!, ref);
        }
      }

      return out;
    });

  const signed = new Map<
    string,
    { updatedAt: string; expires: number; urls: Promise<Map<string, string>> }
  >();
  const getSignedUrl = async ({ document, settings }: LinearPageRef, upload: string) => {
    let entry = signed.get(document.id);
    if (entry?.updatedAt !== document.updatedAt || entry.expires <= Date.now()) {
      const urls = settings.client.client
        .rawRequest<{ document: Pick<LinearDocumentNode, "content"> }, { id: string }>(
          documentQuery,
          { id: document.id },
          { "public-file-urls-expire-in": String(SIGNED_FOR) },
        )
        .then(({ data }) => {
          const out = new Map<string, string>();
          for (const match of (data?.document.content ?? "").matchAll(uploadUrls)) {
            out.set(match[1]!, match[0]);
          }

          return out;
        });
      const created = {
        updatedAt: document.updatedAt,
        expires: Date.now() + (SIGNED_FOR - 60) * 1000,
        urls,
      };
      signed.set(document.id, created);
      urls.catch(() => {
        if (signed.get(document.id) === created) signed.delete(document.id);
      });
      entry = created;
    }

    return (await entry.urls).get(upload);
  };

  const fetchFile = async (ref: LinearPageRef, upload: string): Promise<FetchedFile> => {
    const url = await getSignedUrl(ref, upload);
    const response = url ? await fetch(url) : undefined;
    if (!response?.ok) {
      throw new VueshoError(
        `Linear answers ${response?.status ?? "no URL"} for the file "${upload}" of the document "${ref.document.url}".`,
      );
    }

    const type = response.headers.get("Content-Type");
    const mediaType = type?.split(";")[0]!.trim() ?? "";
    return { type, extension: EXTENSIONS[mediaType] ?? ".bin", body: await response.arrayBuffer() };
  };

  const files = createCache<Promise<FetchedFile>>();
  const getFile = (ref: LinearPageRef, upload: string) =>
    files([upload], () => fetchFile(ref, upload));

  const getPath = async (ref: LinearPageRef, upload: string) =>
    render === "static"
      ? `${path}/${upload}${(await getFile(ref, upload)).extension}`
      : `${path}/${upload}`;

  const respondNotFound = () => new Response("Linear file not found", { status: 404 });

  return {
    getPath,
    route: {
      path: `${path}/[...path]`,
      render,
      staticParams:
        render === "static"
          ? () =>
              Promise.all(
                [...listUploads()].map(async ([upload, ref]) => ({
                  path: (await getPath(ref, upload)).slice(path.length + 1).split("/"),
                })),
              )
          : undefined,
      GET: async (_request, { params }) => {
        const requested = params.path.join("/");
        const upload = render === "static" ? requested.replace(/\.\w+$/, "") : requested;
        const ref = listUploads().get(upload);
        if (!ref || (await getPath(ref, upload)) !== `${path}/${requested}`) {
          return respondNotFound();
        }

        if (render === "static") {
          const file = await getFile(ref, upload);
          const body = file.body ?? (await fetchFile(ref, upload)).body;
          file.body = undefined;
          return new Response(body, file.type ? { headers: { "Content-Type": file.type } } : {});
        }

        const url = await getSignedUrl(ref, upload);
        if (!url) return respondNotFound();

        return new Response(null, {
          status: 302,
          headers: { "Cache-Control": "private, no-store", Location: url },
        });
      },
    },
  };
}
