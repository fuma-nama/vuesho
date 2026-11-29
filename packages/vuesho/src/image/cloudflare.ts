import type { AppShape, Plugin } from "../site/plugin";
import { ON_CLOUDFLARE } from "../host-presets";
import { sortAscending, DEVICE_SIZES, IMAGE_SIZES } from "./sizes";

/**
 * The options of the image transformations of Cloudflare
 * (https://developers.cloudflare.com/images/transform-images/transform-via-url/).
 */
export interface CloudflareImageOptions {
  /** The path that transforms images on the zone. @defaultValue "/cdn-cgi/image" */
  path?: string;
  /** The screen widths an image fills. @defaultValue those of Next.js, from 640 to 3840 */
  deviceSizes?: number[];
  /** The widths it serves below `deviceSizes`, for images narrower than the screen. @defaultValue 16 to 384 */
  imageSizes?: number[];
  /** The qualities it serves, from 1 to 100. An image gets the one closest to its `quality`. @defaultValue any */
  qualities?: number[];
  /**
   * The format it serves. Cloudflare's `json`, which Fumapress's `cloudflareImage` accepts, is left out: it answers
   * with the image's size and format instead of the image, so every image on the site would fail to load.
   *
   * @defaultValue "auto", the best one that the browser accepts
   */
  format?: "auto" | "avif" | "webp" | "jpeg" | "png";
  /** How an image fits the width. */
  fit?: "scale-down" | "contain" | "cover" | "crop" | "pad";
  /** Transforms SVG images too. @defaultValue false */
  dangerouslyAllowSVG?: boolean;
}

/**
 * Optimizes the images of the site with the image transformations of Cloudflare, once the site deploys there: the
 * presets of Nitro for Cloudflare. The zone of the site must have transformations enabled, so the recommended preset
 * leaves it out, and its settings list the origins of remote images.
 */
export function cloudflareImage<C extends AppShape = AppShape>(
  options: CloudflareImageOptions = {},
): Plugin<C> {
  const {
    path = "/cdn-cgi/image",
    deviceSizes = DEVICE_SIZES,
    imageSizes = IMAGE_SIZES,
    qualities,
    format = "auto",
    fit,
  } = options;

  const transform = [`width={width}`, `quality={quality}`, `format=${format}`, fit && `fit=${fit}`];

  return {
    name: "cloudflare-image",
    rootProps() {
      if (!ON_CLOUDFLARE.has(this.nitroPreset ?? "")) return;

      // No `remotePatterns`: the settings of the zone list the origins of remote images, which the build can't read.
      return {
        image: {
          url: `${path.replace(/\/$/, "")}/${transform.filter(Boolean).join(",")}/{src}`,
          deviceSizes: sortAscending(deviceSizes),
          imageSizes: sortAscending(imageSizes),
          qualities,
          dangerouslyAllowSVG: options.dangerouslyAllowSVG,
        },
      };
    },
  };
}
