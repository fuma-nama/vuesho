import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createCache } from "vuesho/config";
import type { GeneratedDoc } from ".";
import { isInNodeModules } from "./project";

/**
 * Where the generator keeps its results across builds. It is synchronous, as the rules of markdown-it that call the
 * generator are.
 */
export interface GeneratorCache {
  read(key: string): unknown;
  write(key: string, value: unknown): void;
}

interface GeneratorFileCacheOptions {
  /**
   * The folder of the cache, from the root of the site. It holds this cache's results only.
   *
   * @defaultValue "node_modules/.vuesho/typescript"
   */
  dir?: string;
}

/**
 * A cache of the results of the generator in a folder, which the next build and `vuesho dev` read instead of running
 * TypeScript.
 */
export function generatorFileCache(options: GeneratorFileCacheOptions = {}): GeneratorCache {
  const results = createCache<unknown>({
    persistIn: options.dir ?? "node_modules/.vuesho/typescript",
  });

  return {
    read: (key) => results.read([key]),
    write: (key, value) => results.write([key], value),
  };
}

/** The tables of a result, and the files it read, its own file included. */
export interface Generated {
  docs: GeneratedDoc[];
  files: string[];
}

interface CacheEntry {
  /** Each file the result read, relative to the working directory, with the hash of its text. */
  files: [string, string][];
  docs: GeneratedDoc[];
}

/**
 * Gives results from `cache` while every file they read has the same text. A file's hash is kept while its size and
 * modification time stay the same, or, for a file in `node_modules`, while the generator lives, so checking a cached
 * result reads each file once.
 */
export function createCachedGenerate(cache: GeneratorCache | undefined) {
  const hashes = new Map<string, { stat: string; hash: string }>();

  /** The hash of the text of a file, or none for a file that is gone. */
  function hashFile(file: string): string | undefined {
    const known = hashes.get(file);
    if (known && isInNodeModules(file)) return known.hash;

    let stat: string;
    try {
      const { size, mtimeMs } = statSync(file);
      stat = `${size}:${mtimeMs}`;
    } catch {
      return;
    }

    if (known?.stat === stat) return known.hash;

    const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
    hashes.set(file, { stat, hash });
    return hash;
  }

  /** The result of `generate`, from `cache` while each file it read has the same text. `key` holds what else it depends on. */
  return function generateCached(key: unknown[], generate: () => Generated): Generated {
    if (!cache) return generate();

    const id = createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0, 16);
    const hit = cache.read(id) as CacheEntry | undefined;
    if (hit && hit.files.every(([file, hash]) => hashFile(path.resolve(file)) === hash)) {
      return { docs: hit.docs, files: hit.files.map(([file]) => path.resolve(file)) };
    }

    const result = generate();
    const entry: CacheEntry = {
      files: result.files.map((file) => [path.relative(process.cwd(), file), hashFile(file) ?? ""]),
      docs: result.docs,
    };
    cache.write(id, entry);

    return result;
  };
}
