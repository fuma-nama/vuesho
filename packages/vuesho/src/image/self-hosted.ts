// The optimizer reads an image of the site where a reader reads it: at `site.baseUrl` once deployed, whatever serves
// the file, a host or the server, and at the origin of the request in development, whose host Vite checks against
// `server.allowedHosts` (https://vite.dev/config/server-options#server-allowedhosts). Fumapress's optimizer reads them the
// same way (`packages/fumapress/src/plugins/image/self-hosted.tsx`). What it makes stays in the cache storage of Nitro
// (https://nitro.build/docs/cache), which a site configures with `cache` of its Nitro config.
import type { Sharp } from "sharp";
import { withPath } from "../routes/paths";
import { VueshoError } from "../site/error";
import type { AppShape, Plugin } from "../site/plugin";
import { toRemotePatternSource, type RemotePattern } from "./patterns";
import { sortAscending, DEVICE_SIZES, IMAGE_SIZES } from "./sizes";

/**
 * The options of the image optimizer that the server of the site runs, with `sharp`, with the names of `next/image`
 * where Fumapress's `selfHostedImage` names them otherwise: `remotePatterns` for `allowedHosts`, `qualities` for
 * `quality`, and `maximumResponseBody` for `maxSourceSize`.
 */
export interface SelfHostedImageOptions {
  /** The path of the route that optimizes images, without the base path. @defaultValue "/_vuesho/image" */
  path?: string;
  /**
   * The remote images it optimizes, which should come from hosts you trust. The route refuses images that none of them
   * match.
   */
  remotePatterns?: RemotePattern[];
  /** The screen widths an image fills. @defaultValue those of Next.js, from 640 to 3840 */
  deviceSizes?: number[];
  /** The widths it serves below `deviceSizes`, for images narrower than the screen. @defaultValue 16 to 384 */
  imageSizes?: number[];
  /**
   * The qualities it serves, from 1 to 100. An image gets the one closest to its `quality`, and the route refuses any
   * other. @defaultValue any
   */
  qualities?: number[];
  /**
   * How many seconds the server and browser keep an optimized image, or the `max-age` of the image's own response when
   * that is longer. @defaultValue 14400, 4 hours, as `next/image`
   */
  minimumCacheTTL?: number;
  /** How long it waits for an image, in milliseconds. @defaultValue 4000 */
  fetchTimeout?: number;
  /** The largest image it optimizes, in bytes. @defaultValue 64 MB */
  maximumResponseBody?: number;
}

type Config = Required<Omit<SelfHostedImageOptions, "qualities">> &
  Pick<SelfHostedImageOptions, "qualities">;

const SAFE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/bmp",
  "image/tiff",
]);

/** The header of the requests of the optimizer, so an image at the path of the route itself fails. */
const MARK = "X-Vuesho-Image";
/** As many redirects as Fumapress's optimizer follows, while Next.js follows `images.maximumRedirects`, 3. */
const MAX_REDIRECTS = 5;

interface Failure {
  status: number;
  reason: string;
}

/**
 * What the server keeps of an optimized image. It is JSON, since a cache driver of Nitro other than memory serializes
 * it: the image in base64, its type, how long it is kept and, when the response of its source varies with `Accept`, the
 * `Accept` it was made for.
 */
interface Optimized {
  type: string;
  maxAge: number;
  accept?: string | null;
  image: string;
}

/** An image in its own format, or in WebP for one that `sharp` doesn't write. */
function encodeImage(image: Sharp, type: string, quality: number): { type: string; image: Sharp } {
  switch (type) {
    case "image/avif":
      return { type, image: image.avif({ quality }) };
    case "image/png":
      return { type, image: image.png({ quality }) };
    case "image/jpeg":
      return { type, image: image.jpeg({ quality, mozjpeg: true }) };
    default:
      return { type: "image/webp", image: image.webp({ quality }) };
  }
}

/**
 * Why the optimizer refuses `src`: a URL that no pattern of `remotePatterns` names, or a path with `.` or `..`
 * segments.
 */
function findRefusal(remotePatterns: readonly RegExp[], src: string): string | undefined {
  const url = /^https?:\/\//.test(src) ? URL.parse(src) : null;
  if (url) {
    url.hash = "";
    if (remotePatterns.some((pattern) => pattern.test(url.href))) return;

    return `The image "${src}" is one that no pattern of \`remotePatterns\` names.`;
  }

  const path = src.split("?", 1)[0] ?? "";
  const segments = path.startsWith("/") ? path.slice(1).split("/") : [];
  if (
    segments.length === 0 ||
    segments.some((s) => s === "." || s === ".." || !/^[\w\-.~!$&'()*+,;=:@%]+$/.test(s))
  ) {
    return `The image "${src}" is not a path of the site.`;
  }
}

/**
 * Optimizes the images of the site with `sharp`, on demand in a route of its server, which keeps what it made in the
 * cache of Nitro. It reads an image of the site at `site.baseUrl`, which a build needs, and in `vuesho dev` from the dev
 * server.
 */
export function selfHostedImage<C extends AppShape = AppShape>(
  options: SelfHostedImageOptions = {},
): Plugin<C> {
  const config: Config = {
    path: "/_vuesho/image",
    remotePatterns: [],
    minimumCacheTTL: 14_400,
    fetchTimeout: 4000,
    maximumResponseBody: 64_000_000,
    ...options,
    deviceSizes: sortAscending(options.deviceSizes ?? DEVICE_SIZES),
    imageSizes: sortAscending(options.imageSizes ?? IMAGE_SIZES),
  };

  const widths = new Set([...config.deviceSizes, ...config.imageSizes]);
  const remotePatterns = config.remotePatterns.map(
    (pattern) => new RegExp(toRemotePatternSource(pattern)),
  );

  return {
    name: "self-hosted-image",
    routes({ createApi }) {
      const { baseUrl } = this.site;
      if (!import.meta.env.DEV && baseUrl === undefined) {
        throw new VueshoError(
          '`selfHostedImage()` reads the images of the site at its URL once deployed: set `site.baseUrl` in `.config()`, like `site: { baseUrl: "https://docs.example.com" }`.',
        );
      }

      /** Optimizes an image of the site, or a remote one, read where `origin` serves the site. */
      const optimize = async (
        src: string,
        width: number,
        quality: number,
        origin: string,
        accept: string | null,
      ): Promise<Optimized | Failure> => {
        // Read the image and follow its redirects, each checked as `src` is: a URL of the site stays a path, read with
        // `redirect: "manual"`, since `fetch()` would follow a redirect of the site to any other host. Fumapress's
        // optimizer reads the images of the site the same way. A path of the site needs no pattern, like that of the
        // site's own redirect to the URL of a page, with a query or a trailing slash that `src` couldn't have.
        let url = src;
        let response: Response;

        for (let redirects = 0; ; redirects++) {
          const init: RequestInit = {
            headers: { [MARK]: "1", ...(accept && { Accept: accept }) },
            signal: AbortSignal.timeout(config.fetchTimeout),
            redirect: "manual",
          };

          // The path is set rather than resolved, since a path that starts with `//` would name another host.
          const query = url.indexOf("?");
          const at = url.startsWith("/")
            ? withPath(
                origin,
                query === -1 ? url : url.slice(0, query),
                query === -1 ? "" : url.slice(query),
              )
            : url;
          response = await fetch(at, init);
          if (response.status < 300 || response.status >= 400) break;
          if (redirects === MAX_REDIRECTS) {
            return {
              status: 508,
              reason: `The image "${src}" redirects more than ${MAX_REDIRECTS} times.`,
            };
          }

          const location = response.headers.get("Location");
          if (!location) return { status: 400, reason: "A redirect without `Location`." };

          const next = new URL(location, new URL(url, origin));
          if (next.origin === origin) {
            url = next.pathname + next.search;
            continue;
          }

          const reason = findRefusal(remotePatterns, next.href);
          if (reason) return { status: 403, reason };
          url = next.href;
        }

        if (!response.ok || !response.body) return { status: 404, reason: "Image not found" };

        const type = response.headers.get("Content-Type")?.split(";")[0]!.trim().toLowerCase();
        if (!type || !SAFE_TYPES.has(type)) {
          return { status: 400, reason: "The resource is not an image that the optimizer reads." };
        }

        // The body, which stops once it passes `maximumResponseBody`.
        const tooLarge = { status: 413, reason: "The image is too large." };
        const max = config.maximumResponseBody;
        if (Number(response.headers.get("Content-Length")) > max) return tooLarge;

        const chunks: Uint8Array[] = [];
        let total = 0;

        for await (const chunk of response.body) {
          total += chunk.byteLength;
          if (total > max) return tooLarge;
          chunks.push(chunk);
        }

        const body = Buffer.concat(chunks, total);
        const vary = response.headers.get("Vary")?.toLowerCase() ?? "";
        // The `s-maxage` or `max-age` of the response, which `getMaxAge()` of `next/image` reads.
        const directives = new Map(
          (response.headers.get("Cache-Control") ?? "").split(",").map((directive) => {
            const [key, value] = directive.trim().toLowerCase().split("=", 2);
            return [key ?? "", (value ?? "").replace(/^"(.*)"$/, "$1")];
          }),
        );
        const age = directives.get("s-maxage") || directives.get("max-age") || "";
        const maxAge = Math.max(config.minimumCacheTTL, Number.parseInt(age, 10) || 0);

        try {
          // The image at `width`.
          const { default: sharp } = await import("sharp");
          const resized = sharp(body).resize(width, undefined, {
            fit: "inside",
            withoutEnlargement: true,
          });

          const out = encodeImage(resized, type, quality);

          const image = (await out.image.toBuffer()).toString("base64");

          // A response that varies with every header can't be kept.
          return {
            type: out.type,
            maxAge: vary.includes("*") ? 0 : maxAge,
            accept: vary.includes("accept") ? accept : undefined,
            image,
          };
        } catch (error) {
          console.error("[Vuesho] The image optimizer failed:", error);
          return { status: 500, reason: "The image optimizer failed." };
        }
      };

      // Made on the first request, since only a running server has the cache of Nitro. Development reads the image on
      // each request, so an edited image shows.
      let optimizer: Promise<typeof optimize> | undefined;

      createApi({
        path: config.path,
        GET: async (request) => {
          const { searchParams, origin: own } = new URL(request.url);
          const origin =
            import.meta.env.DEV || baseUrl === undefined ? own : new URL(baseUrl).origin;
          const src = searchParams.get("src");
          const width = Number.parseInt(searchParams.get("width") ?? "", 10);
          const quality = Number.parseInt(searchParams.get("quality") ?? "75", 10);

          if (
            !src ||
            !widths.has(width) ||
            !(quality >= 1 && quality <= 100) ||
            (config.qualities && !config.qualities.includes(quality)) ||
            request.headers.has(MARK)
          ) {
            return new Response("Bad Request", { status: 400 });
          }

          const reason = findRefusal(remotePatterns, src);
          if (reason) return new Response(reason, { status: 403 });

          // The optimizer, kept with `defineCachedFunction()` of Nitro by source, width and quality for
          // `minimumCacheTTL`, or the `max-age` of the source when it is longer, as `next/image` keeps an image.
          optimizer ??= import.meta.env.DEV
            ? Promise.resolve(optimize)
            : import("nitro/cache").then(({ defineCachedFunction }) =>
                defineCachedFunction(optimize, {
                  name: "vuesho:image",
                  getKey: (src, width, quality) => `${width}:${quality}:${src}`,
                  // A refusal or a failure isn't kept, nor is an image used for another `Accept` than the one it was
                  // made for.
                  validate: ({ value }, { args }) =>
                    !!value &&
                    "image" in value &&
                    (value.accept === undefined || value.accept === args[4]),
                  getMaxAge: ({ value }) => (value && "image" in value ? value.maxAge : 0),
                }),
              );

          const accept = request.headers.get("Accept");
          const run = await optimizer;
          let result = await run(src, width, quality, origin, accept);

          // A request that came while another one made the image shares its result, which Nitro's cache settles by its
          // key, without \`Accept\`, so an image made for another \`Accept\` is made again for this one.
          if ("image" in result && result.accept !== undefined && result.accept !== accept) {
            result = await optimize(src, width, quality, origin, accept);
          }

          if (!("image" in result)) return new Response(result.reason, { status: result.status });

          return new Response(Buffer.from(result.image, "base64"), {
            headers: {
              "Content-Type": result.type,
              // As `next/image` sends it, with no time in development, so an edited image shows on a reload.
              "Cache-Control": `public, max-age=${import.meta.env.DEV ? 0 : result.maxAge}, must-revalidate`,
              "Content-Security-Policy": "script-src 'none'; frame-src 'none'; sandbox;",
              "X-Content-Type-Options": "nosniff",
              "Content-Disposition": "inline",
            },
          });
        },
      });
    },
    rootProps() {
      return {
        image: {
          url: `${this.addBasePath(config.path)}?src={src}&width={width}&quality={quality}`,
          deviceSizes: config.deviceSizes,
          imageSizes: config.imageSizes,
          qualities: config.qualities,
          remotePatterns: config.remotePatterns,
        },
      };
    },
  };
}
