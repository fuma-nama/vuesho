import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { VueshoError } from "./error";
import { createMemoryCache, type Cache } from "./memory-cache";

export interface CacheOptions {
  /**
   * A folder, from the folder the site runs in, that also persists the values for the next build, like
   * `node_modules/.vuesho/twoslash`. Give each cache a folder of its own: two caches in one folder read each other's
   * values under the same keys. The keys and the values are JSON.
   */
  persistIn?: string;
  /**
   * Turned off with `false`, the cache keeps nothing: each call makes the value, `read()` gives `undefined` and
   * `write()` keeps nothing.
   * @defaultValue true
   */
  enabled?: boolean;
}

/**
 * Creates a cache of values by a list of keys, like what a plugin makes from the content, keyed on `getLoader()` and a
 * language. The returned function gives the value of the keys, and makes it with `create` on the first read. A key that
 * is an object is held weakly, so its values go with it, and any other key is kept as long as the cache, so values
 * under keys like the input of a request grow with each new one. A promise that rejects is forgotten, so the next read
 * tries again. With `persistIn`, the values are kept in that folder instead, for the next build too.
 */
export function createCache<V>(options: CacheOptions = {}): Cache<V> {
  if (options.enabled === false) {
    return Object.assign((_keys: readonly unknown[], create: () => V) => create(), {
      read: () => undefined,
      write() {},
    });
  }

  return options.persistIn ? createPersistedCache<V>(options.persistIn) : createMemoryCache<V>();
}

/**
 * The JSON of the keys or the values of the cache in `folder`, which fails on what JSON doesn't keep as it is, like a
 * `Map` it would write as `{}`.
 */
function toJson(value: unknown, what: "keys" | "values", folder: string): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, json: unknown) {
    // The value as it is, since the replacer is given what its `toJSON()` returns.
    const own = this[key];
    let found: string | undefined;
    if (typeof own === "number" && !Number.isFinite(own)) found = `${own}`;
    // JSON leaves out a property of `undefined`, which reads as `undefined` again, but makes one in an array `null`.
    else if (own === undefined && Array.isArray(this)) found = "`undefined` in an array";
    else if (typeof own === "function" || typeof own === "symbol" || typeof own === "bigint") {
      found = `a ${typeof own}`;
    } else if (typeof own === "object" && own !== null && !Array.isArray(own)) {
      const plain = [Object.prototype, null].includes(Object.getPrototypeOf(own));
      if (!plain) found = `a ${own.constructor?.name ?? "class"}`;
      else if (own !== json) found = "an object with `toJSON()`";
    }

    if (found) {
      throw new VueshoError(
        `The cache in \`${folder}\` keeps JSON, and its ${what} hold ${found}: give strings, numbers, booleans, \`null\`, arrays and plain objects.`,
      );
    }
    return json;
  });
}

function createPersistedCache<V>(folder: string): Cache<V> {
  const dir = path.resolve(folder);
  const fileOf = (keys: readonly unknown[]) => {
    const hash = createHash("sha256")
      .update(toJson(keys, "keys", folder))
      .digest("hex");
    return path.join(dir, `${hash.slice(0, 16)}.json`);
  };

  const read = (keys: readonly unknown[]): V | undefined => {
    const file = fileOf(keys);
    try {
      return JSON.parse(readFileSync(file, "utf8")) as V;
    } catch {
      // A file that is missing, or cut short by a build that stopped, holds no value, which is made again.
    }
  };

  const write = (keys: readonly unknown[], value: V) => {
    const json = toJson(value, "values", folder);
    mkdirSync(dir, { recursive: true });
    writeFileSync(fileOf(keys), json);
  };

  const cached = (keys: readonly unknown[], create: () => V): V => {
    const known = read(keys);
    if (known !== undefined) return known;

    const value = create();
    write(keys, value);
    return value;
  };

  return Object.assign(cached, { read, write });
}
