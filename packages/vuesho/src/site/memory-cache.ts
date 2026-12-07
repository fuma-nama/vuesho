interface Level<V> {
  objects: WeakMap<object, Level<V>>;
  values: Map<unknown, Level<V>>;
  kept?: { value: V };
}

const createLevel = <V>(): Level<V> => ({ objects: new WeakMap(), values: new Map() });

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

export function createMemoryCache<V>(): Cache<V> {
  const root = createLevel<V>();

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
