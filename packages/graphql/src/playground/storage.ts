// Copied from `packages/graphql/src/playground/storage.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import { isPlainObject } from "@vuesho/stf";

const StorageKey = "vuesho-graphql-playground";

export interface StoredState {
  url?: string;
  /** The headers by the origin of their endpoint, so the headers of one endpoint are never sent to another. */
  headers?: Record<string, Record<string, string>>;
}

/**
 * The origin that the stored headers are kept by, or `undefined` for an invalid URL. A WebSocket URL shares the origin
 * of its HTTP endpoint.
 */
export function getEndpointOrigin(url: string): string | undefined {
  if (url.length === 0) return undefined;

  try {
    return new URL(url, window.location.origin).origin.replace(/^ws(s?):/, "http$1:");
  } catch {
    return undefined;
  }
}

/** Parses and checks the stored state, and leaves out what has another shape. */
export function parseStoredState(raw: string | null): StoredState {
  if (!raw) return {};

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};

    const { url, headers } = parsed;
    const out: StoredState = {};
    if (typeof url === "string") out.url = url;
    if (!isPlainObject(headers)) return out;

    // `JSON.parse()` defines a `__proto__` key as an own property, and an invalid entry is deleted in place.
    for (const origin of Object.keys(headers)) {
      const scoped = headers[origin];
      if (!isPlainObject(scoped)) {
        delete headers[origin];
        continue;
      }

      for (const name of Object.keys(scoped)) {
        if (typeof scoped[name] !== "string") delete scoped[name];
      }
    }

    out.headers = headers as StoredState["headers"];
    return out;
  } catch {
    return {};
  }
}

export function readStored(): StoredState {
  try {
    return parseStoredState(localStorage.getItem(StorageKey));
  } catch {
    return {};
  }
}

export function writeStored(state: StoredState): void {
  try {
    localStorage.setItem(StorageKey, JSON.stringify(state));
  } catch {
    // The storage is blocked, so the state lasts until the page reloads.
  }
}
