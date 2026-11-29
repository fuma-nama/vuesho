import { getErrorDetail, VueshoError } from "../site/error";

/** The width and height of an image, which its element takes before it loads. */
export interface ImageSize {
  width: number;
  height: number;
}

/**
 * An image of another site on a page, as the compile lists it: its URL, what a size that can't be read does, the
 * timeout of `imageSize.external`, and where it is, from the project root.
 */
export interface RemoteImage {
  url: string;
  onError: "error" | "ignore" | "hide";
  timeout?: number;
  file: string;
  line: number;
  column: number;
}

/** The size of an image of another site as the page receives it, or `null` for one that the page leaves out. */
export type SentSize = [width: number, height: number] | null;

/** The reads of the sizes of images of other sites, which the compile of a page starts and its server module awaits. */
export interface ImageSizeReads {
  /** The size of an image of another site, read once, and again after a read failed unless failures are kept. */
  read(url: string, timeout?: number): Promise<ImageSize>;
  /** The sizes the page receives, by URL, which fail as `onError` of each image says. */
  readAll(images: readonly RemoteImage[]): Promise<Record<string, SentSize>>;
}

/**
 * The reads of the sizes of a project. A build keeps a size whose read failed, so it fails again without a second read,
 * like for each page that shows it, while development reads it again, in case the network is back.
 */
export function createImageSizeReads({ keepFailed }: { keepFailed: boolean }): ImageSizeReads {
  const reads = new Map<string, Promise<ImageSize>>();

  function read(url: string, timeout?: number): Promise<ImageSize> {
    let size = reads.get(url);
    if (!size) {
      const own = import("@fumari/image-size").then(async ({ probe }) => {
        const { width, height } = await probe(
          new URL(url),
          timeout === undefined ? {} : { timeout },
        );
        return { width, height };
      });
      // A read that nothing awaits yet, like one the compile starts, isn't an unhandled rejection.
      own.catch(() => {
        if (!keepFailed && reads.get(url) === own) reads.delete(url);
      });
      reads.set(url, own);
      size = own;
    }

    return size;
  }

  async function readAll(images: readonly RemoteImage[]): Promise<Record<string, SentSize>> {
    const failed: VueshoError[] = [];

    const sizes = await Promise.all(
      images.map(async (image): Promise<SentSize | undefined> => {
        try {
          const { width, height } = await read(image.url, image.timeout);
          return [width, height];
        } catch (error) {
          if (image.onError === "hide") return null;

          if (image.onError === "error") {
            failed.push(
              new VueshoError(
                `The size of the image \`${image.url}\` can't be read: ${getErrorDetail(error).replace(/\.$/, "")}. To fix it, write it as \`<img width height>\` with its size, or turn off the sizes of external images with \`imageSize.external: false\` of the Markdown options.`,
                { file: image.file, line: image.line, column: image.column, code: "E-IMAGE-SIZE" },
              ),
            );
          }
        }
      }),
    );
    if (failed.length > 1) throw new VueshoError(failed.map(getErrorDetail).join("\n"));
    if (failed[0]) throw failed[0];

    const sent: Record<string, SentSize> = {};

    for (const [i, { url }] of images.entries()) {
      const size = sizes[i];
      // An image whose size failed with `onError: "ignore"` gets none, and loads without one.
      if (size !== undefined) sent[url] = size;
    }

    return sent;
  }

  return { read, readAll };
}
