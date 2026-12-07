// Ported from `Image` of Fumapress (`packages/fumapress/src/components/image.tsx`), which follows `Image` of Next.js.
/*!
The MIT License (MIT)

Copyright (c) 2025 Vercel, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import {
  defineComponent,
  h,
  inject,
  mergeProps,
  onMounted,
  ref,
  type ImgHTMLAttributes,
  type PropType,
} from "vue";
import { appStateKey, routerKey, useBuildError } from "../app/composables";
import { resolveReplacingSlot } from "../app/theme";
import { splitPath } from "../routes/paths";
import { VueshoError } from "../site/error";
import type { ImageOptimizer } from "../site/plugin";
import { createBlurSvg } from "./blur";
import { toLocalPatternSource, toRemotePatternSource } from "./patterns";

interface CompiledPatterns {
  remotePatterns?: RegExp[];
  localPatterns?: RegExp[];
}

const compiledPatterns = new WeakMap<ImageOptimizer, CompiledPatterns>();

function compilePatterns(optimizer: ImageOptimizer): CompiledPatterns {
  let compiled = compiledPatterns.get(optimizer);
  if (!compiled) {
    compiled = {
      remotePatterns: optimizer.remotePatterns?.map((p) => new RegExp(toRemotePatternSource(p))),
      localPatterns: optimizer.localPatterns?.map((p) => new RegExp(toLocalPatternSource(p))),
    };
    compiledPatterns.set(optimizer, compiled);
  }

  return compiled;
}

/** The props of `Image`, besides the attributes of an `<img>`. */
export interface ImageProps {
  /**
   * The URL of the image, as the browser requests it: a path with the base path, a path relative to the page, or a
   * URL.
   */
  src?: string;
  /** The text of the image for a reader who can't see it. */
  alt?: string;
  /** The width the image renders at, in pixels, which the widths of its `srcset` start from without `sizes`. */
  width?: number | string;
  /** The height the image renders at, in pixels. */
  height?: number | string;
  /** The `sizes` of the `<img>`, which the widths of its `srcset` follow. */
  sizes?: string;
  /**
   * The quality of the optimized image, from 1 to 100, or the closest one that the optimizer serves.
   * @defaultValue 75
   */
  quality?: number;
  /** Renders a plain `<img>`, as an SVG image or one in a `data:` URL always is. */
  unoptimized?: boolean;
  /**
   * Loads the image at once, with a preload link, for an image that the reader sees first, while another image loads
   * lazily, once it nears the screen. @defaultValue false
   */
  preload?: boolean;
  /**
   * What shows until the image loads: `"blur"` for `blurDataURL` blurred, or the `data:` URL of an image. Markdown
   * gives local images a blurred one with `imagePlaceholder: "blur"`. @defaultValue "empty"
   */
  placeholder?: "blur" | "empty" | `data:image/${string}`;
  /** A small image, as a `data:` URL, that `placeholder: "blur"` blurs, like one of 8 pixels wide. */
  blurDataURL?: string;
}

function parseLength(value: number | string | undefined): number | undefined {
  if (typeof value !== "string") return value;

  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    throw new VueshoError(
      `\`Image\` takes a whole number of pixels as \`width\` and \`height\`, and received "${value}".`,
    );
  }

  return parsed;
}

const FIX =
  "give the options to the plugin of the optimizer, listed after `recommendedPreset({ image: false })` for one of the preset, or give the image `unoptimized`";

const isInlineUrl = (url: string) => /^(?:data|blob):/i.test(url);

function findClosestQuality(qualities: readonly number[] | undefined, asked: number): number {
  if (!qualities?.length) return asked;
  return qualities.reduce((closest, each) =>
    Math.abs(each - asked) < Math.abs(closest - asked) ? each : closest,
  );
}

/**
 * An image, optimized by the image optimizer of the site, as `rootProps.image` of a plugin gives it: its `srcset` lists
 * the widths that `sizes`, or `width` without it, needs. Without an optimizer, it renders a plain `<img>`. It loads
 * lazily unless `preload` is set, as `next/image` does.
 */
export const Image = /* @__PURE__ */ defineComponent(
  (props: ImageProps & ImgHTMLAttributes, { attrs }) => {
    const state = inject(appStateKey, null);
    const router = inject(routerKey, null);
    const buildError = useBuildError();
    const element = ref<HTMLImageElement | null>(null);
    const loaded = ref(false);
    const markLoaded = () => {
      const img = element.value;
      if (!img) return;

      const decoded = "decode" in img ? img.decode() : Promise.resolve();
      decoded
        .catch(() => {})
        .then(() => {
          loaded.value = true;
        });
    };

    // An image that loaded before the app hydrated sends no event that Vue sees.
    onMounted(() => {
      if (element.value?.complete) markLoaded();
    });

    return () => {
      const width = parseLength(props.width);
      const height = parseLength(props.height);
      const page = router ? router.currentRoute.value.href : import.meta.env.BASE_URL;

      let src = props.src || undefined;
      if (src && !/^(?:https?|data|blob):/i.test(src)) {
        const base = new URL(page, "http://localhost");
        const resolved = new URL(src, base);
        if (resolved.origin !== base.origin) {
          throw new VueshoError(
            `\`Image\` takes a path or a URL with its protocol as \`src\`, and received "${src}".`,
          );
        }

        src = resolved.pathname + resolved.search;
      }

      const optimizer = state?.site.rootProps.image;
      const base = { ...attrs, loading: attrs.loading ?? (props.preload ? "eager" : "lazy") };
      let optimized: { sizes?: string; srcset?: string; src?: string } = {
        sizes: props.sizes,
        src,
      };

      const servedAsIs =
        isInlineUrl(src ?? "") ||
        (!optimizer?.dangerouslyAllowSVG && /\.svg$/i.test(splitPath(src ?? "")[0]));

      if (src && optimizer && !props.unoptimized && !servedAsIs) {
        if (import.meta.env.SSR) {
          const { remotePatterns, localPatterns } = compilePatterns(optimizer);

          if (src.startsWith("/")) {
            const { pathname, search } = new URL(src, "http://localhost");
            const path = pathname + search;
            if (localPatterns && !localPatterns.some((pattern) => pattern.test(path))) {
              buildError(
                `The image "${src}" is one that no pattern of \`localPatterns\` of the image optimizer names: add a pattern of its path, like \`{ pathname: "${src.replace(/\/[^/]*$/, "")}/**" }\`, ${FIX}.`,
              );
            }
          } else if (remotePatterns && /^https?:/i.test(src) && URL.canParse(src)) {
            const url = new URL(src);
            url.hash = "";
            if (!remotePatterns.some((pattern) => pattern.test(url.href))) {
              buildError(
                `The remote image "${src}" is one that no pattern of \`remotePatterns\` of the image optimizer names: add a pattern of its host, like \`{ protocol: "https", hostname: "${url.hostname}" }\`, ${FIX}.`,
              );
            }
          }
        }

        const quality = findClosestQuality(optimizer.qualities, props.quality ?? 75);

        const { deviceSizes, imageSizes } = optimizer;
        const served = imageSizes && [...imageSizes, ...deviceSizes].sort((a, b) => a - b);
        let widths = deviceSizes;
        let kind: "w" | "x" = "w";

        if (props.sizes) {
          widths = served ?? deviceSizes;
          const shares = [...props.sizes.matchAll(/(^|\s)(1?\d?\d)vw/g)].map((match) =>
            Number(match[2]),
          );

          if (shares.length > 0) {
            const smallest = deviceSizes[0]! * Math.min(...shares) * 0.01;
            const below = widths.findLastIndex((each) => each < smallest);
            if (below !== -1) widths = widths.slice(below + 1);
          }
        } else if (width !== undefined) {
          // A third density costs more data for no visible detail
          // (https://blog.twitter.com/engineering/en_us/topics/infrastructure/2019/capping-image-fidelity-on-ultra-high-resolution-devices.html).
          kind = "x";

          if (served) {
            const fit = (target: number) => served.find((each) => each >= target) ?? served.at(-1)!;
            widths = [...new Set([fit(width), fit(width * 2)])];
          } else widths = [width, width * 2];
        }

        const query = optimizer.url.indexOf("?");
        const srcGoesInQuery = query !== -1 && query < optimizer.url.indexOf("{src}");
        const value = srcGoesInQuery ? encodeURIComponent(src) : src.replace(/^\//, "");

        const formatUrl = (each: number) =>
          optimizer.url
            .replace("{src}", () => value)
            .replace("{width}", String(each))
            .replace("{quality}", String(quality));

        optimized = {
          sizes: !props.sizes && kind === "w" ? "100vw" : props.sizes,
          srcset: widths
            .map((each, i) => `${formatUrl(each)} ${kind === "w" ? each : i + 1}${kind}`)
            .join(", "),
          // `src` comes last, since Safari fetches it as soon as it is set, before `sizes` and `srcset` would apply.
          src: formatUrl(widths.at(-1)!),
        };
      }

      const { placeholder, blurDataURL } = props;
      let background: Record<string, string> | undefined;

      if (!loaded.value && placeholder && placeholder !== "empty") {
        if (placeholder === "blur" && !blurDataURL) {
          throw new VueshoError(
            `\`Image\` with the src "${src}" has \`placeholder: "blur"\` and no \`blurDataURL\`: give it a small image as a \`data:\` URL, or leave \`placeholder\` out.`,
          );
        }

        const image =
          placeholder === "blur"
            ? `data:image/svg+xml;charset=utf-8,${createBlurSvg(blurDataURL!, width, height)}`
            : placeholder;

        background = {
          backgroundSize: "cover",
          backgroundPosition: "50% 50%",
          backgroundRepeat: "no-repeat",
          backgroundImage: `url("${image}")`,
        };
      }

      const placeholderProps = background
        ? {
            ref: element,
            style: background,
            onLoad: markLoaded,
            onError: () => {
              loaded.value = true;
            },
          }
        : {};

      const img = h(
        "img",
        mergeProps({ ...base, alt: props.alt, width, height, ...optimized }, placeholderProps),
      );
      if (!props.preload || !optimized.src || isInlineUrl(optimized.src)) return img;

      // Without `href`, a browser that reads no `imagesrcset` preloads nothing rather than the wrong width.
      const preload = h("link", {
        rel: "preload",
        as: "image",
        href: optimized.srcset ? undefined : optimized.src,
        imagesrcset: optimized.srcset,
        imagesizes: optimized.srcset ? optimized.sizes : undefined,
        crossorigin: attrs.crossorigin,
        referrerpolicy: attrs.referrerpolicy,
        fetchpriority: attrs.fetchpriority,
      });

      return [preload, img];
    };
  },
  {
    name: "Image",
    inheritAttrs: false,
    props: {
      src: String,
      alt: String,
      width: [Number, String] as PropType<number | string>,
      height: [Number, String] as PropType<number | string>,
      sizes: String,
      quality: Number,
      unoptimized: Boolean,
      preload: Boolean,
      placeholder: String as PropType<ImageProps["placeholder"]>,
      blurDataURL: String,
    },
  },
);

/**
 * The image of the UI, like that of Markdown and of `ImageZoom`: the component that fills the slot `image` of the theme,
 * or else `Image`. The ported UI passes `priority`, the prop of Fumadocs' framework image, which is `preload` here, as
 * `next/image` 16 renamed it, and an image with it also gets a high priority, as `next/image` gives it for Fumadocs on
 * Next.js.
 */
export const FrameworkImage = /* @__PURE__ */ defineComponent(
  (props: ImgHTMLAttributes & { priority?: boolean }, { attrs }) => {
    const state = inject(appStateKey, null);
    const custom = state ? resolveReplacingSlot(state.theme, "image") : undefined;

    return () =>
      custom
        ? h(custom, { ...attrs, preload: props.priority })
        : h(Image, {
            fetchpriority: props.priority ? "high" : undefined,
            preload: props.priority,
            ...attrs,
          });
  },
  {
    name: "FrameworkImage",
    inheritAttrs: false,
    props: { priority: Boolean },
  },
);
