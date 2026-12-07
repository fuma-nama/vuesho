import {
  onMounted,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
  type ShallowRef,
} from "vue";
import { isPlainObject } from "@vuesho/stf";

export interface ServerStore<T> {
  server: Readonly<Ref<T | null>>;
  /** Selects a server by key, and resets its variables to the default values. */
  setServer: (key: string) => void;
  setServerVariables: (variables: Record<string, string>) => void;
}

export interface ServerStoreOptions<T> {
  storageKey: MaybeRefOrGetter<string>;
  /** The key of a server, like its id or URL. */
  keyOf: (server: T) => string;
  /** The state of a server key, or `null` when the key doesn't exist. */
  resolve: (key: string) => T | null;
  /** The key to select by default. */
  defaultKey?: string;
}

/**
 * Keeps the selected server of an API page in `localStorage`.
 */
export function useServerStore<T extends { variables: Record<string, string> }>({
  storageKey,
  keyOf,
  resolve,
  defaultKey,
}: ServerStoreOptions<T>): ServerStore<T> {
  const server: ShallowRef<T | null> = shallowRef(
    defaultKey !== undefined ? resolve(defaultKey) : null,
  );

  // Read once mounted, since hydration renders what the server rendered.
  function restore(key: string) {
    try {
      const cached = localStorage.getItem(key);
      if (!cached) return;

      const value: unknown = JSON.parse(cached);
      if (!isPlainObject(value) || !isPlainObject(value.variables)) return;

      const restored = resolve(keyOf(value as T));
      if (restored) {
        server.value = { ...restored, variables: value.variables as Record<string, string> };
      }
    } catch {
      // Blocked storage and a malformed value are ignored.
    }
  }
  onMounted(() => {
    watch(() => toValue(storageKey), restore, { immediate: true });
  });

  return {
    server,
    setServer(key) {
      const next = resolve(key);
      if (!next) return;

      store(toValue(storageKey), next);
      server.value = next;
    },
    setServerVariables(variables) {
      const prev = server.value;
      if (!prev) return;

      const next = { ...prev, variables };
      store(toValue(storageKey), next);
      server.value = next;
    },
  };
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // With blocked storage, the selection lasts until the page reloads.
  }
}
