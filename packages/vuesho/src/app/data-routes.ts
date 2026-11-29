import { joinBase } from "../routes/paths";
import { VueshoError } from "../site/error";

/** The data routes as the app reads them, on the server and in the browser. A path without a value reads `undefined`. */
export interface Load {
  <T = unknown>(path: string): Promise<T | undefined>;
  /** The value of a path read already, which hydration takes without waiting. */
  peek: (path: string) => { value: unknown } | undefined;
  /** Forgets the value of a path, so the next read requests it again. */
  forget: (path: string) => void;
  /** Whether the server answers a path that has no page data, like with a file or a redirect. */
  canAnswer: (path: string) => Promise<boolean>;
}

/**
 * The data routes as the browser reads them, with the values the server sent with the page and the paths it read
 * without a value. A 404 resolves to `undefined` and is cached, while a failed request rejects and is retried the next
 * time.
 */
export function createLoad(
  base: string,
  loaded: Record<string, unknown>,
  missing: readonly string[] = [],
): Load {
  const entries: [string, unknown][] = [
    ...missing.map((path): [string, unknown] => [path, undefined]),
    ...Object.entries(loaded),
  ];

  const cache = new Map(entries.map(([path, value]) => [path, Promise.resolve(value)]));
  // The settled values, which `peek` reads synchronously.
  const values = new Map<string, unknown>(entries);
  const answered = new Map<string, Promise<boolean>>();
  // The URLs the document preloads and the server answers, with the slash of `trailingSlash`.
  const toUrl = (path: string) => joinBase(base, path, import.meta.env.VUESHO_TRAILING_SLASH);

  const read = (path: string) => {
    const known = cache.get(path);
    if (known) return known;

    // A read that `forget()` superseded keeps its value to itself, and its failure drops no newer read.
    const value: Promise<unknown> = fetch(toUrl(path))
      .then((response) => {
        if (response.status === 404) return undefined;
        if (!response.ok) {
          throw new VueshoError(`The data route "${path}" failed: ${response.status}.`);
        }

        return response.json();
      })
      .then(
        (own: unknown) => {
          if (cache.get(path) === value) values.set(path, own);
          return own;
        },
        (error: unknown) => {
          if (cache.get(path) === value) cache.delete(path);
          throw error;
        },
      );

    cache.set(path, value);
    return value;
  };

  return Object.assign(read, {
    peek(path: string) {
      if (!values.has(path)) return undefined;
      return { value: values.get(path) };
    },
    forget(path: string) {
      cache.delete(path);
      values.delete(path);
    },
    canAnswer(path: string) {
      let known = answered.get(path);

      if (!known) {
        // A redirect counts as an answer, which the request of the document then follows. A failure is asked again.
        known = fetch(toUrl(path), { method: "HEAD", redirect: "manual" }).then(
          (response) => response.status !== 404,
        );

        answered.set(path, known);
        known.catch(() => answered.delete(path));
      }

      return known;
    },
  }) as Load;
}
