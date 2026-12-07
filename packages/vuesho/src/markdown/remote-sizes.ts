import { getErrorDetail, VueshoError } from "../site/error";

export interface ImageSize {
  width: number;
  height: number;
}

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

export interface ImageSizeReads {
  read(url: string, timeout?: number): Promise<ImageSize>;
  readAll(images: readonly RemoteImage[]): Promise<Record<string, SentSize>>;
}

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
      if (size !== undefined) sent[url] = size;
    }

    return sent;
  }

  return { read, readAll };
}
