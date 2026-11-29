import { linkValidationPlugin, type LinkValidationOptions } from "./link-validation";
import { llmsPlugin, type LLMsOptions } from "./llms.txt";
import { robotsPlugin, type RobotsOptions } from "./robots";
import { rssPlugin, type RSSOptions } from "./rss";
import { minisearchPlugin, type MiniSearchPluginOptions } from "../search/minisearch";
import { netlifyImage } from "../image/netlify";
import { vercelImage } from "../image/vercel";
import { SITEMAP_PATH, sitemapPlugin, type SitemapOptions } from "./sitemap";
import type { AppShape, Plugin } from "../site/plugin";
import type { NpmOptions } from "../markdown/code-tabs";
import { codeTabsPlugin, npmPlugin } from "../markdown/plugins";

/** The options of each plugin of the recommended preset. `false` leaves a plugin out. */
export interface RecommendedPresetOptions<C extends AppShape = AppShape> {
  /** Groups code blocks with a `tab` into tabs. */
  codeTabs?: false;
  /** Turns an `npm` code block into tabs with the command for each package manager. */
  npm?: NpmOptions | false;
  /** Serves a `/sitemap.xml` of the pages, which needs `site.baseUrl`. */
  sitemap?: SitemapOptions<C> | false;
  /** Serves `/robots.txt`, which names the sitemap. */
  robots?: RobotsOptions | false;
  /** Serves `llms.txt`, `llms-full.txt` and each page's Markdown at `<page>.md`. */
  llms?: LLMsOptions<C> | false;
  /** Serves an RSS feed of the pages, which needs `site.baseUrl`. */
  rss?: RSSOptions<C> | false;
  /** The options for `minisearchPlugin()`. Set it to `false` to list another engine's plugin instead. */
  search?: MiniSearchPluginOptions<C> | false;
  /** Checks the links in generated pages, and fails the build on a dead link. */
  linkValidation?: LinkValidationOptions<C> | false;
  /**
   * The Vercel and Netlify image optimizers, each of which optimizes the site's images when the site deploys to its
   * platform. Set it to `false` to list an optimizer with options, or none.
   */
  image?: false;
}

/**
 * Code tabs and the tabs of package managers, a sitemap, robots.txt, llms.txt, an RSS feed, search with MiniSearch,
 * link validation, and the image optimizers of Vercel and Netlify, as plugins for `.plugins()`. To replace one, set it
 * to `false` and list your own plugin.
 */
export function recommendedPreset<C extends AppShape = AppShape>(
  options: RecommendedPresetOptions<NoInfer<C>> = {},
): Plugin<C>[] {
  const { codeTabs, npm, sitemap, robots, llms, rss, search, linkValidation, image } = options;
  const out: Plugin<C>[] = [];

  // The syntax that the preset of Fumadocs MDX gives every page, `remarkCodeTab` and `remarkNpm`.
  if (codeTabs !== false) out.push(codeTabsPlugin<C>());
  if (npm !== false) out.push(npmPlugin<C>(npm));
  if (sitemap !== false) out.push(sitemapPlugin<C>(sitemap));

  if (robots !== false) {
    out.push(
      robotsPlugin<C>({
        ...(sitemap !== false && { sitemap: sitemap?.path ?? SITEMAP_PATH }),
        ...robots,
      }),
    );
  }

  if (llms !== false) out.push(llmsPlugin<C>(llms));
  if (rss !== false) out.push(rssPlugin<C>(rss));
  if (search !== false) out.push(minisearchPlugin<C>(search));
  if (linkValidation !== false) out.push(linkValidationPlugin<C>(linkValidation));
  // The optimizers of the platforms are part of the core rather than packages of their own: image optimization is a
  // capability of the framework of a site, like `next/image` for Fumadocs, and the framework package of Fumapress has
  // one optimizer per platform (`packages/fumapress/src/plugins/image/` of Fumapress).
  // Only the two that work wherever their preset runs are listed, while the preset of Fumapress also adds Cloudflare's
  // and, on Node.js with sharp installed, the self-hosted one (`recommendedPreset()` of `packages/fumapress/src/press.ts`).
  // Cloudflare transforms images only on a zone whose transformations are turned on, a setting of its dashboard that the
  // build can't read, so the default would break every image of a site without it. The self-hosted one would turn on
  // when sharp resolves, which it can as a dependency of another package, and then resize images in the site's own
  // server, in development too, for a site that never chose it.
  if (image !== false) out.push(vercelImage<C>(), netlifyImage<C>());
  return out;
}
