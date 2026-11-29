import type { NitroConfig } from "nitro/types";
import type { AppShape, Plugin } from "../site/plugin";
import {
  toVercelLocalPattern,
  toVercelRemotePattern,
  type LocalPattern,
  type RemotePattern,
} from "./patterns";
import { ON_VERCEL } from "../host-presets";
import { sortAscending, DEVICE_SIZES, IMAGE_SIZES } from "./sizes";

/**
 * The options of Vercel's image optimizer (https://vercel.com/docs/build-output-api/configuration#images), with the
 * names of `next/image`.
 *
 * Left out of the options of Fumapress's `vercelImage`:
 * - `domains`, since `remotePatterns` with a `hostname` does the same, and Next.js deprecates `domains` for it;
 * - the formats `image/jpeg` and `image/png` of `formats`, which Vercel's config doesn't take: its formats are AVIF
 *   and WebP, and a browser that accepts neither gets the format of the image (`ImageFormat` of
 *   https://vercel.com/docs/build-output-api/configuration#images).
 */
export interface VercelImageOptions {
  /** The screen widths an image fills. @defaultValue those of Next.js, from 640 to 3840 */
  deviceSizes?: number[];
  /** The widths it serves below `deviceSizes`, for images narrower than the screen. @defaultValue 16 to 384 */
  imageSizes?: number[];
  /** The qualities it serves. An image gets the one closest to its `quality`. @defaultValue any */
  qualities?: number[];
  /** The remote images it optimizes. Vercel refuses images that none of them match. */
  remotePatterns?: RemotePattern[];
  /** The site's images it optimizes. Vercel refuses images that none of them match. @defaultValue every one */
  localPatterns?: LocalPattern[];
  /** The formats it serves to browsers that accept them. @defaultValue ["image/webp"] */
  formats?: ("image/avif" | "image/webp")[];
  /** The minimum time it keeps an optimized image, in seconds. */
  minimumCacheTTL?: number;
  /** Optimizes SVG images too, which can run scripts. @defaultValue false */
  dangerouslyAllowSVG?: boolean;
  /** The `Content-Security-Policy` for optimized images. */
  contentSecurityPolicy?: string;
  /**
   * The `Content-Disposition` for optimized images. With `attachment`, a browser that opens an image's URL downloads
   * it.
   */
  contentDispositionType?: "inline" | "attachment";
}

/**
 * Optimizes the images of the site with Vercel's image optimizer, once the site deploys to Vercel: the `vercel` and
 * `vercel-static` presets of Nitro. It writes `images` of the config of the build output.
 */
export function vercelImage<C extends AppShape = AppShape>(
  options: VercelImageOptions = {},
): Plugin<C> {
  const {
    deviceSizes = DEVICE_SIZES,
    imageSizes = IMAGE_SIZES,
    qualities,
    remotePatterns,
    localPatterns,
    ...rest
  } = options;

  const devices = sortAscending(deviceSizes);
  const images: Record<string, unknown> = {
    ...rest,
    // Vercel's config names every width it serves `sizes`.
    sizes: sortAscending([...imageSizes, ...deviceSizes]),
    // Vercel's config requires `domains`.
    domains: [],
    ...(remotePatterns && { remotePatterns: remotePatterns.map(toVercelRemotePattern) }),
    ...(localPatterns && { localPatterns: localPatterns.map(toVercelLocalPattern) }),
    // Nitro's type of `images` lacks `qualities`, which Vercel reads.
    ...(qualities && { qualities }),
  };

  return {
    name: "vercel-image",
    nitro: { vercel: { config: { images } } } as NitroConfig,
    rootProps() {
      if (!ON_VERCEL.has(this.nitroPreset ?? "")) return;

      return {
        image: {
          url: "/_vercel/image?url={src}&w={width}&q={quality}",
          deviceSizes: devices,
          imageSizes: sortAscending(imageSizes),
          qualities,
          dangerouslyAllowSVG: options.dangerouslyAllowSVG,
          remotePatterns: remotePatterns ?? [],
          localPatterns,
        },
      };
    },
  };
}
