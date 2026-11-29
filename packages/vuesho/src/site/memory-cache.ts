// The cache of values in memory, apart from the cache that persists them, so the app and the server of any runtime
// import it without Node's file system.

/** The values kept under a list of keys, one level per key. */
interface Level<V> {
  objects: WeakMap<object, Level<V>>;
  values: Map<unknown, Level<V>>;
  kept?: { value: V };
}

const createLevel = <V>(): Level<V> => ({ objects: new WeakMap(), values: new Map() });

/** The map of a level that holds a key, a weak one for an object, so its values go with it. */
const mapOf = <V>(level: Level<V>, key: unknown) =>
  (typeof key === "object" && key !== null) || typeof key === "function"
    ? level.objects
    : level.values;

/** A cache of values by a list of keys. */
export interface Cache<V> {
  /** The value of the keys, made with `create` on the first read. */
  (keys: readonly unknown[], create: () => V): V;
  /** The value kept under the keys, or `undefined`, like for an adapter that reads by key. */
  read(keys: readonly unknown[]): V | undefined;
  /** Keeps `value` under the keys. */
  write(keys: readonly unknown[], value: V): void;
}

/**
 * A cache in memory: a key that is an object is held weakly, so its values go with it, and a promise that rejects is
 * forgotten, so the next read tries again.
 */
export function createMemoryCache<V>(): Cache<V> {
  const root = createLevel<V>();

  /** The level of the keys, made at the first use of each key. */
  const levelOf = (keys: readonly unknown[]): Level<V> => {
    let own = root;

    for (const key of keys) {
      const map = mapOf(own, key);
      let next = map.get(key as object);
      if (!next) {
        next = createLevel();
        map.set(key as object, next);
      }

      own = next;
    }

    return own;
  };

  const cached = (keys: readonly unknown[], create: () => V): V => {
    const own = levelOf(keys);
    if (own.kept) return own.kept.value;

    const kept = { value: create() };
    own.kept = kept;

    if (kept.value instanceof Promise) {
      kept.value.catch(() => {
        if (own.kept === kept) own.kept = undefined;
      });
    }

    return kept.value;
  };

  return Object.assign(cached, {
    // A read walks the keys without making their levels, so keys that have no value leave nothing behind.
    read(keys: readonly unknown[]) {
      let own: Level<V> | undefined = root;
      for (const key of keys) {
        own = mapOf(own, key).get(key as object);
        if (!own) return;
      }

      return own.kept?.value;
    },
    write(keys: readonly unknown[], value: V) {
      levelOf(keys).kept = { value };
    },
  });
}
