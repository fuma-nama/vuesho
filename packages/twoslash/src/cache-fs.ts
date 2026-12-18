import { createCache } from "vuesho/config";
import type { TwoslashTypesCache } from "./transformer";
import { getTwoslasherVersions, type TwoslasherOptions, type TwoslashReturn } from "./twoslasher";

/**
 * A port of the file system cache of `fumadocs-twoslash` (`packages/twoslash/src/cache-fs.ts` of Fumadocs), which comes
 * from the one of `@shikijs/vitepress-twoslash`. A result is keyed by its code, its language, the options of the
 * twoslasher and the versions it ran on, so a change of any of them resolves the types again.
 */

interface TwoslashFileCacheOptions {
  /**
   * The folder of the cache, from the root of the site. It holds this cache's results only.
   *
   * @defaultValue "node_modules/.vuesho/twoslash"
   */
  dir?: string;
}

/**
 * A cache of the types of the code blocks in a folder, which the next build and `vuesho dev` read instead of running
 * TypeScript.
 */
export function twoslashFileCache(options: TwoslashFileCacheOptions = {}): TwoslashTypesCache {
  const results = createCache<TwoslashReturn>({
    persistIn: options.dir ?? "node_modules/.vuesho/twoslash",
  });

  // The functions of the options don't serialize, so they stay out of the key.
  const keysOf = (code: string, lang = "", twoslashOptions: TwoslasherOptions = {}) => [
    lang,
    JSON.stringify(twoslashOptions),
    code,
    ...getTwoslasherVersions(code, lang, twoslashOptions),
  ];

  return {
    read: (code, lang, twoslashOptions) =>
      results.read(keysOf(code, lang, twoslashOptions)) ?? null,
    write: (code, data, lang, twoslashOptions) =>
      results.write(keysOf(code, lang, twoslashOptions), data),
  };
}
