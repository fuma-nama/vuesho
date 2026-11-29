import type { TwoslashShikiReturn, TwoslashTypesCache } from "@shikijs/twoslash/core";
import type { CreateTwoslashVueOptions } from "twoslash-vue";
import { createCache } from "vuesho/config";

/**
 * A port of the file system cache of `fumadocs-twoslash` (`packages/twoslash/src/cache-fs.ts` of Fumadocs), which comes
 * from the one of `@shikijs/vitepress-twoslash`. A result is keyed by its code, its language and the options of the
 * twoslasher, so a change of any of them resolves the types again.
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
  const results = createCache<TwoslashShikiReturn>({
    persistIn: options.dir ?? "node_modules/.vuesho/twoslash",
  });

  const keysOf = (code: string, lang = "", twoslashOptions: CreateTwoslashVueOptions = {}) => {
    // A module of TypeScript doesn't serialize, so it stays out of the key.
    const { tsModule: _, ...rest } = twoslashOptions;
    return [lang, JSON.stringify(rest), code];
  };

  return {
    read: (code, lang, twoslashOptions) =>
      results.read(keysOf(code, lang, twoslashOptions)) ?? null,
    write: (code, data, lang, twoslashOptions) =>
      results.write(keysOf(code, lang, twoslashOptions), data),
  };
}
