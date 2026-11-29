import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { probe } from "@fumari/image-size";
import type { Token } from "markdown-it";
import { classifyUrl, splitPath } from "../routes/paths";
import { createCache } from "../site/cache";
import type { Awaitable } from "../site/types";
import { diagnoseAt, findOffset, toPosition, findSources, type PageEnv } from "./env";
import type { ImageSizeReads, RemoteImage } from "./remote-sizes";
import { toPosixPath } from "../site/file-path";

export interface ImageSizeOptions {
  /** Reads external image sizes over the network. @defaultValue true */
  external?: boolean | { timeout?: number };
  /** What to do with an image whose size can't be read. @defaultValue "error" */
  onError?: "error" | "ignore" | "hide" | ((error: Error) => void);
}

export function toImageImport(page: string, from: string, url: string): string {
  const file = path.resolve(path.dirname(from), decodeURI(url));
  const specifier = toPosixPath(path.relative(path.dirname(page), file));

  return specifier.startsWith(".") ? specifier : `./${specifier}`;
}

/**
 * Reads the sizes of the images of a page before it renders, as `remark-image` of Fumadocs reads them, so an image takes
 * its space before it loads, and gives each image file its `placeholder`. For an image of another site, the compile
 * starts reading its size and marks the image. The server's module of the page awaits the read (`vite/plugin.ts`),
 * while the browser's module never waits on the network.
 */
export function createImageSizeReader(
  options: ImageSizeOptions | false = {},
  sizes: ImageSizeReads,
  placeholder?: (file: string) => Awaitable<string | undefined>,
) {
  // By the time the file last changed, so an edit in development makes it again.
  const placeholders = createCache<Promise<string | undefined>>();
  const { onError = "error" } = options || {};
  const timeout =
    options && typeof options.external === "object" ? options.external.timeout : undefined;

  return async function prepare(
    tokens: Token[],
    env: PageEnv,
    publicDir: string | undefined,
    readImage: (file: string) => boolean = () => true,
  ) {
    if (options === false && !placeholder) return;
    const sources = findSources(tokens, env);
    const tasks: Promise<unknown>[] = [];

    for (const [index, token] of tokens.entries()) {
      const source = sources[index]!;

      for (const image of token.children ?? []) {
        if (image.type !== "image") continue;

        const src = String(image.attrGet("src") ?? "");
        // An SVG may have no size and needs none, as in Fumadocs.
        const svg = src.endsWith(".svg");
        const fail = (thrown: unknown, fix: string) => {
          if (options === false || onError === "ignore" || svg) return;
          const error = thrown instanceof Error ? thrown : new Error(String(thrown));

          if (onError === "hide") image.hidden = true;
          else if (typeof onError === "function") onError(error);
          else
            diagnoseAt(
              env,
              source,
              "E-IMAGE-SIZE",
              findOffset(source, image, token),
              `The size of the image \`${src}\` can't be read: ${error.message.replace(/\.$/, "")}. To fix it, ${fix}.`,
            );
        };
        let at: { file: string } | { url: URL };

        if (/^https?:\/\//.test(src)) {
          const url = URL.parse(src);
          if (!url) {
            fail(new Error("it is no URL"), "write the URL of the image");
            continue;
          }
          at = { url };
        } else if (src.startsWith("file:///")) at = { file: fileURLToPath(src) };
        else {
          const kind = classifyUrl(src);
          const dir = kind === "file" ? path.dirname(source.file) : publicDir;
          if (kind === "external" || dir === undefined) continue;

          let file: string;
          try {
            file = decodeURI(splitPath(src)[0]);
          } catch {
            // The page can't import the image, whatever `onError` of its size says.
            image.hidden = true;
            diagnoseAt(
              env,
              source,
              "E-IMAGE-SIZE",
              findOffset(source, image, token),
              `The path of the image \`${src}\` has a malformed escape: escape it as a URL, like \`%20\` for a space.`,
            );
            continue;
          }
          at = { file: path.join(dir, file) };
        }

        if ("file" in at && !readImage(path.resolve(at.file))) continue;

        if (placeholder && "file" in at) {
          const { file } = at;
          tasks.push(
            (async () => {
              // A file that can't be read gets none, and fails as `onError` of the sizes says.
              const found = await stat(file).catch(() => undefined);
              const url =
                found && (await placeholders([file, found.mtimeMs], async () => placeholder(file)));

              if (url) image.attrSet("placeholder", url);
            })(),
          );
        }
        if (options === false) continue;

        if ("url" in at) {
          if (options.external === false) continue;
          const mode = svg || typeof onError === "function" ? "ignore" : onError;
          const file = toPosixPath(path.relative(process.cwd(), source.file));
          const remote: RemoteImage = {
            url: at.url.href,
            onError: mode,
            ...(timeout !== undefined && { timeout }),
            file,
            ...toPosition(source, findOffset(source, image, token)),
          };

          const size = sizes.read(remote.url, timeout);

          if (typeof onError === "function" && !svg)
            size.catch((error: unknown) =>
              onError(error instanceof Error ? error : new Error(String(error))),
            );

          image.meta = { ...image.meta, remoteImage: remote };
          continue;
        }

        const { file } = at;
        const size = probe(file).then(
          ({ width, height }) => {
            image.attrSet("width", String(width));
            image.attrSet("height", String(height));
          },
          (thrown: unknown) =>
            fail(
              thrown,
              `check that \`${file}\` exists and is an image, or write it as \`<img width height>\` with its size`,
            ),
        );

        tasks.push(size);
      }
    }

    await Promise.all(tasks);
  };
}
