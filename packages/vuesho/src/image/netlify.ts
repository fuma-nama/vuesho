import type { AppShape, Plugin } from "../site/plugin";
import { toRemotePatternSource, type RemotePattern } from "./patterns";
import { ON_NETLIFY } from "../host-presets";
import { DEVICE_SIZES } from "./sizes";

// The Image CDN serves images without a function, so the static preset of Netlify has it too.

/** The options of Netlify's Image CDN (https://docs.netlify.com/build/image-cdn/overview/). */
export interface NetlifyImageOptions {
  /**
   * The remote images it optimizes, which the plugin writes as regular expressions in `remote_images`. Netlify refuses
   * images that none of them match.
   */
  remotePatterns?: RemotePattern[];
  /** The qualities it serves, from 1 to 100. An image gets the one closest to its `quality`. @defaultValue any */
  qualities?: number[];
}

/**
 * Optimizes the images of the site with Netlify's Image CDN, once the site deploys to Netlify: the `netlify`,
 * `netlify-edge` and `netlify-static` presets of Nitro. It serves any width, in the format that the browser accepts.
 */
export function netlifyImage<C extends AppShape = AppShape>(
  options: NetlifyImageOptions = {},
): Plugin<C> {
  const { remotePatterns, qualities } = options;

  return {
    name: "netlify-image",
    ...(remotePatterns && {
      nitro: {
        netlify: {
          config: { images: { remote_images: remotePatterns.map(toRemotePatternSource) } },
        },
      },
    }),
    rootProps() {
      if (!ON_NETLIFY.has(this.nitroPreset ?? "")) return;

      return {
        image: {
          url: "/.netlify/images?url={src}&w={width}&q={quality}",
          deviceSizes: DEVICE_SIZES,
          qualities,
          remotePatterns: remotePatterns ?? [],
        },
      };
    },
  };
}
