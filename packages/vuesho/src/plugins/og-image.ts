/**
 * Open Graph images of the pages, rendered with Takumi. `takumi-js` is an optional peer.
 *
 * @module
 */
import type { RenderOptions } from "takumi-js";
import type { Context } from "../site/context";
import { VueshoError, getErrorDetail } from "../site/error";
import type { AppShape, HeadEnv, LangEnv, PageEnv, Plugin } from "../site/plugin";
import { createCache } from "../site/cache";
import { createImageTags } from "../site/head";
import { toPageFile, createPageFileRoute, warnWithoutBaseUrl } from "./site-files";
import type { Awaitable } from "../site/types";
// The type is declared next to the template, which passes it to `defineProps`.
import type { OGImageProps } from "../theme/og/types";

export type { OGImageProps };

/** The options of Takumi's `render()`, without those the plugin sets: the size, the format and the language. */
type OGImageRenderOptions = RenderOptions extends infer T
  ? T extends unknown
    ? Omit<T, "width" | "height" | "format" | "lang">
    : never
  : never;

export interface OGImageOptions<C extends AppShape = AppShape> {
  /** The image width, in pixels. @defaultValue 1200 */
  width?: number;
  /** The image height, in pixels. @defaultValue 630 */
  height?: number;
  /** Picks the pages that get an image. A page it returns `false` for has none. */
  filter?: (env: PageEnv<C>) => boolean;
  /**
   * Options for Takumi's `render()`, like the images' fonts. It can be a function of the language, called once per
   * language on its first image: `({ lang }) => ({ fonts: googleFonts(...) })`.
   */
  options?: OGImageRenderOptions | ((env: LangEnv<C>) => Awaitable<OGImageRenderOptions>);
  /** The image format, which ends the image URL, like `/guide/install.png`. @defaultValue "webp" */
  format?: "webp" | "png";
}

type OGImageTypes = { bodies: { "og-image": OGImageProps } };

/**
 * Generates an Open Graph image for each page with Takumi, at `<page>.webp` or `<page>.png`, except the pages that `filter` leaves out
 * and those with `noindex`. The template is the component `bodies["og-image"]` of the theme, which receives
 * {@link OGImageProps}.
 */
export function ogImagePlugin<C extends AppShape = AppShape>({
  width = 1200,
  height = 630,
  filter,
  options,
  format = "webp",
}: OGImageOptions<NoInfer<C>> = {}): Plugin<C, OGImageTypes> {
  const toImagePath = (url: string) => toPageFile(url, `.${format}`);

  /**
   * The image the plugin draws for a page: none for a page with an image of its own at `ogImage.url`, `noindex`, or
   * that `filter` leaves out. A page shown in the fallback language has the image of the page it shows. The plugin
   * reads `ogImage` and never writes it, so a plugin of the site can give its texts.
   */
  async function resolveImage(
    ctx: Context<C>,
    env: HeadEnv<C>,
  ): Promise<{ url: string; width: number; height: number; alt?: string } | undefined> {
    const origin = env.page && ctx.getFallbackOrigin(env.page);
    if (origin) {
      const own = await ctx.getPageEnv(origin.url);
      return own && resolveImage(ctx, own);
    }

    const { pageData } = env;
    const { ogImage } = pageData;
    if (ogImage?.url !== undefined || pageData.noindex || (filter && !filter(env))) return;

    return { url: toImagePath(env.path), width, height, alt: ogImage?.title ?? pageData.title };
  }

  // Once per language of a site, and again after a failure, like a download of fonts that failed.
  const optionsOf = createCache<Promise<OGImageRenderOptions>>();

  return {
    name: "og-image",
    theme: "vuesho/theme/og",
    // Nitro resolves packages with the conditions `wasm` and `unwasm`, and `@takumi-rs/wasm/auto`, which `takumi-js`
    // imports, lists `unwasm` first, before `node`. Bundled, Takumi would run its WebAssembly build in Node, slower and
    // with more memory, where the server can load its native one from `node_modules`. Nitro traces a package with its
    // own conditions, which would leave out the files of the native build, so the whole packages are kept: Takumi, its
    // native build, and the WebAssembly one, which its module for Node imports. A runtime without `node_modules`, like
    // Cloudflare Workers, bundles Takumi with its WebAssembly build.
    nitro: { traceDeps: ["takumi-js*", "@takumi-rs/core*", "@takumi-rs/wasm*"] },
    // The head of the page links the image, in place of `ogImage` of the page data, which other writers give.
    async head(env) {
      const image = await resolveImage(this, env);
      return image && createImageTags(this, image);
    },
    deriveRoutes({ createApi }, { lang }) {
      // One route serves the images of every language, created in the call for the default language.
      if (lang !== this.defaultLanguage) return;

      // The pages the build generates that have an image of the plugin, which only reading a page tells: a page that
      // renders on demand is read with its request.
      const listPages = async () => {
        const urls: string[] = [];
        const add = (url: string) => {
          if (this.getPageRender(url) === "static") urls.push(url);
        };

        for (const page of this.getPages()) add(page.url);
        for (const route of this.getPageRoutes()) {
          for (const page of route.pages) add(page.path);
        }

        const images = await Promise.all(
          urls.map(async (url) => {
            const env = await this.getPageEnv(url);
            return env && (await resolveImage(this, env))?.url === toImagePath(url);
          }),
        );

        return urls.filter((_, i) => images[i]);
      };

      createApi(
        createPageFileRoute(`.${format}`, listPages, async (url, request) => {
          const path = toImagePath(url);
          const env = await this.getPageEnv(url, request);
          if (!env || (await resolveImage(this, env))?.url !== path)
            return new Response(null, { status: 404 });

          const { pageData, lang } = env;
          const { name, description, lang: tag, dir } = this.getSite(lang);

          try {
            const props: OGImageProps = {
              page: { url, pageData },
              site: { name, description, lang: tag, dir },
            };

            const [html, own, takumi] = await Promise.all([
              this.getBodyHtml({ type: "og-image", props }),
              optionsOf([this, lang], async () =>
                typeof options === "function" ? options({ lang }) : (options ?? {}),
              ),
              // Imported here because the build evaluates the plugins of the config, and it must never load Takumi.
              import("takumi-js"),
            ]);

            const input = { ...own, width, height, lang: tag };

            // `render()` has an overload per format, so each format is a call of its own.
            const image =
              format === "png"
                ? await takumi.render(html, { ...input, format })
                : await takumi.render(html, { ...input, format });

            return new Response(image, { headers: { "Content-Type": `image/${format}` } });
          } catch (error) {
            throw new VueshoError(
              `The Open Graph image "${path}" failed to render: ${getErrorDetail(error)}`,
              {
                cause: error,
              },
            );
          }
        }),
      );
    },
    build() {
      warnWithoutBaseUrl(
        this,
        "The pages have no Open Graph image in their head: a card reads full URLs only",
      );
    },
  };
}
