/**
 * Open Graph images of the pages, rendered with Takumi. `takumi-js` is an optional peer.
 *
 * @module
 */
import type { RenderOptions } from "takumi-js";
import type { StandardSchemaV1 } from "../content/schema";
import type { Context } from "../site/context";
import { VueshoError, getErrorDetail } from "../site/error";
import type { AppShape, HeadEnv, LangEnv, PageEnv, Plugin } from "../site/plugin";
import { createCache } from "../site/cache";
import type { HeadTag } from "../site/head";
import { toPageFile, createPageFileRoute, warnWithoutBaseUrl } from "./site-files";
import type { Awaitable, PageData } from "../site/types";
// The type is declared next to the template, which passes it to `defineProps`.
import type { OGImageProps } from "../theme/og/types";

export type { OGImageProps };

/** The options of Takumi's `render()`, without those the plugin sets: the size, the format and the language. */
type OGImageRenderOptions = RenderOptions extends infer T
  ? T extends unknown
    ? Omit<T, "width" | "height" | "format" | "lang">
    : never
  : never;

/** The texts of a page's image, in place of its title and description. */
interface OGImageTexts {
  title?: string;
  description?: string;
}

const OG_IMAGE_JSON_SCHEMA = {
  type: "object",
  properties: { title: { type: "string" }, description: { type: "string" } },
  additionalProperties: false,
};

/** The `ogImage` field of the frontmatter, an object of the strings `title` and `description`. */
const ogImageField: StandardSchemaV1<unknown, OGImageTexts> = {
  "~standard": {
    version: 1,
    vendor: "vuesho",
    validate(value) {
      const valid =
        typeof value === "object" &&
        value !== null &&
        Object.entries(value).every(
          ([key, item]) => (key === "title" || key === "description") && typeof item === "string",
        );

      return valid
        ? { value: value as OGImageTexts }
        : { issues: [{ message: "expected an object of the strings `title` and `description`" }] };
    },
    jsonSchema: {
      input: () => OG_IMAGE_JSON_SCHEMA,
      output: () => OG_IMAGE_JSON_SCHEMA,
    },
  },
};

/** The texts of a page's image: those of `ogImage`, or the page's title and description. */
function getTexts({ ogImage, title, description }: PageData & OwnPageData): OGImageTexts {
  return { title: ogImage?.title ?? title, description: ogImage?.description ?? description };
}

export interface OGImageOptions<C extends AppShape = AppShape> {
  /** The image width, in pixels. @defaultValue 1200 */
  width?: number;
  /** The image height, in pixels. @defaultValue 630 */
  height?: number;
  /** Picks the pages that get an image. A page it returns `false` for has none. */
  filter?: (env: PageEnv<C>) => boolean;
  /**
   * Options for Takumi's `render()`, like the images' fonts. It can be a function of the language, called once per
   * language on its first image: `({ lang }) => ({ fonts: googleFonts(...) })`. Without `fonts`, a language of a
   * script other than Latin draws with its Noto font from Google Fonts.
   */
  options?: OGImageRenderOptions | ((env: LangEnv<C>) => Awaitable<OGImageRenderOptions>);
  /** The image format, which ends the image URL, like `/guide/install.png`. @defaultValue "webp" */
  format?: "webp" | "png";
}

type OwnPageData = {
  /** The texts of the page's Open Graph image, from its frontmatter or a plugin's `transformPage`. */
  ogImage?: OGImageTexts;
};

type OGImageTypes = {
  bodies: { "og-image": OGImageProps };
  frontmatter: {
    /** The texts of the page's Open Graph image, in place of its title and description. */
    ogImage?: OGImageTexts;
  };
  pageData: OwnPageData;
};

// Takumi's own font draws Latin, so the images of other scripts draw with a Noto family of Google Fonts.
const SCRIPT_FONTS: Record<string, string> = {
  Hans: "Noto Sans SC",
  Hant: "Noto Sans TC",
  Jpan: "Noto Sans JP",
  Kore: "Noto Sans KR",
  Arab: "Noto Sans Arabic",
  Hebr: "Noto Sans Hebrew",
  Thai: "Noto Sans Thai",
  Deva: "Noto Sans Devanagari",
  Cyrl: "Noto Sans",
  Grek: "Noto Sans",
};

/** The options of a language: the site's, with the fonts of its script when they give none. */
async function readRenderOptions(
  own: OGImageRenderOptions,
  tag: string,
): Promise<OGImageRenderOptions> {
  if (own.fonts) return own;

  const family = SCRIPT_FONTS[new Intl.Locale(tag).maximize().script ?? ""];
  if (!family) return own;

  const { googleFonts } = await import("takumi-js/helpers");
  try {
    return { ...own, fonts: await googleFonts([{ name: family, weight: "100..900" }]) };
  } catch (error) {
    throw new VueshoError(
      `The Open Graph images in "${tag}" need the font "${family}", which failed to download from Google Fonts: ${getErrorDetail(error)}. Give fonts of your own with \`options.fonts\` of \`ogImagePlugin()\`.`,
      { cause: error },
    );
  }
}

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
   * The path of the image the plugin draws for a page, and its alt text: none for a page with `noindex`, or that
   * `filter` leaves out. A page shown in the fallback language has the image of the page it shows.
   */
  async function resolveImage(
    ctx: Context<C>,
    env: HeadEnv<C>,
  ): Promise<{ url: string; alt?: string } | undefined> {
    const origin = env.page && ctx.getFallbackOrigin(env.page);
    if (origin) {
      const own = await ctx.getPageEnv(origin.url);
      return own && resolveImage(ctx, own);
    }

    const { pageData } = env;
    if (pageData.noindex || (filter && !filter(env))) return;

    return { url: toImagePath(env.path), alt: getTexts(pageData).title };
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
    frontmatter: { ogImage: ogImageField },
    transformPage(_data, { page }) {
      const ogImage = page && Reflect.get(page.data, "ogImage");
      if (ogImage) return { ogImage: ogImage as OGImageTexts };
    },
    async head(env) {
      // Social cards resolve no relative URL, so the image is in the head only with `site.baseUrl`.
      const { baseUrl } = this.site;
      const image = baseUrl ? await resolveImage(this, env) : undefined;
      if (!baseUrl || !image) return;

      const meta = (property: string, content: string): HeadTag => ({
        tag: "meta",
        attrs: { property, content },
      });
      const tags = [
        meta("og:image", new URL(this.addBasePath(image.url), baseUrl).href),
        meta("og:image:width", String(width)),
        meta("og:image:height", String(height)),
      ];
      if (image.alt) tags.push(meta("og:image:alt", image.alt));
      tags.push({ tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } });

      return tags;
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
              ...getTexts(pageData),
              page: { url, pageData },
              site: { name, description, lang: tag, dir },
            };

            const [html, own, takumi] = await Promise.all([
              this.getBodyHtml({ type: "og-image", props }),
              optionsOf([this, lang], async () =>
                readRenderOptions(
                  typeof options === "function" ? await options({ lang }) : (options ?? {}),
                  tag,
                ),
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
