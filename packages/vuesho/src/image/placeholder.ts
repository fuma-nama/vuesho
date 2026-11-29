import path from "node:path";
import { VueshoError } from "../site/error";
import { createBlurSvg } from "./blur";

// The size and the quality of the image that the placeholder blurs, and the formats it reads, as `getBlurImage()` of
// the image loader of Next.js (`packages/next/src/build/webpack/loaders/next-image-loader/blur.ts`).
const SIZE = 8;
const QUALITY = 70;
const FORMATS: Record<string, "jpeg" | "png" | "webp" | "avif"> = {
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".png": "png",
  ".webp": "webp",
  ".avif": "avif",
};

/**
 * The placeholder of an image file, for `imagePlaceholder: "blur"` of the Markdown options: a `data:` URL of the image
 * shrunk to 8 pixels on its longer side with sharp, and blurred, as `placeholder: "blur"` of `next/image` shows a static
 * image. It's `undefined` for a format other than JPEG, PNG, WebP and AVIF, and for an animated image. Only the build's
 * compiler of pages imports it, as the image loader of Next.js makes the placeholder of a static import in the build, so
 * no server bundles sharp.
 */
export async function createBlurPlaceholder(file: string): Promise<string | undefined> {
  const format = FORMATS[path.extname(file).toLowerCase()];
  if (!format) return;
  const { default: sharp } = await import("sharp");

  try {
    const image = sharp(file).rotate();
    const { width, height, pages, autoOrient } = await image.metadata();
    if (!width || !height || (pages ?? 1) > 1) return;
    const [w, h] = autoOrient ? [autoOrient.width, autoOrient.height] : [width, height];
    const [blurWidth, blurHeight] =
      w >= h
        ? [SIZE, Math.max(Math.round((h / w) * SIZE), 1)]
        : [Math.max(Math.round((w / h) * SIZE), 1), SIZE];

    const small = await image
      .resize(blurWidth, blurHeight)
      .toFormat(format, { quality: QUALITY })
      .toBuffer();

    const href = `data:image/${format};base64,${small.toString("base64")}`;
    return `data:image/svg+xml;charset=utf-8,${createBlurSvg(href, blurWidth * 40, blurHeight * 40)}`;
  } catch (error) {
    throw new VueshoError(
      `The placeholder of the image "${file}" can't be made: ${(error as Error).message}`,
      { cause: error },
    );
  }
}
