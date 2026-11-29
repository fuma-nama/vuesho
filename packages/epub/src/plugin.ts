import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AppShape, PageEnv, Plugin } from "vuesho/config";
import { VueshoError } from "vuesho/config";

export interface EpubPluginOptions<C extends AppShape = AppShape> {
  /**
   * The book's path in the output, without the base path, whose last segment is the downloaded file's name, or `false`
   * for a book written only to `outputPath`. @defaultValue "/docs.epub"
   */
  path?: string | false;
  /** The book's title. @defaultValue `site.name` of the config */
  title?: string;
  /** The author, or a list of authors. @defaultValue "anonymous" */
  author?: string | string[];
  /** A summary of the book, which e-readers show with its title. */
  description?: string;
  /** The book's publisher. @defaultValue "anonymous" */
  publisher?: string;
  /**
   * The cover image: a site path without the base path, like `/cover.png` from `public/`, a path from the project root,
   * or a URL.
   */
  cover?: string;
  /** The book's stylesheet. @defaultValue `defaultEpubStyles` */
  css?: string;
  /**
   * Leaves out a page when it returns `false`. The book has content pages, so `env.page` is set, and never a page with
   * `noindex`.
   */
  filter?: (env: PageEnv<C>) => boolean;
  /** Another file the build writes the book to, from the project root, like `"docs.epub"`. */
  outputPath?: string;
}

/**
 * The pages of the default language as an EPUB book, which the build writes to `/docs.epub` of the output, as a reader
 * without cookies reads them when the site builds, with the images of the build.
 */
export function epubPlugin<C extends AppShape = AppShape>(
  options: EpubPluginOptions<NoInfer<C>> = {},
): Plugin<C> {
  const { path: at = "/docs.epub", outputPath } = options;
  // Where the book is written, which tells two books of a site apart.
  const place = at === false ? outputPath : at;
  if (place === undefined) {
    throw new VueshoError(
      '`epubPlugin()` has `path: false` and no `outputPath`, so it writes the book nowhere: give `outputPath`, like "docs.epub", or a `path`.',
    );
  }

  return {
    name: `epub:${place}`,
    async build({ files, emitFile }) {
      // The converter and the writer load with the book, so a build without it doesn't load them.
      const { makeBook } = await import("./book");
      const book = await makeBook(this, options, files, place);
      if (at !== false) await emitFile(at, book);

      if (outputPath !== undefined) {
        await mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
        await writeFile(outputPath, book);
      }
    },
  };
}
