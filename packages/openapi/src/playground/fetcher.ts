// The types are copied from `packages/openapi/src/playground/fetcher.ts` of Fumadocs at `fumadocs-openapi@12.6.12`, and
// the build bundles its `createBrowserFetcher()`. The declarations of `fumadocs-openapi/playground` import a module for
// its side effects, which augment `estree` and import `hast` for its React renderer, so the declarations of this
// package name none of them.
import { createBrowserFetcher as createFumadocsFetcher } from "fumadocs-openapi/playground";
import type { RequestData } from "fumadocs-openapi/requests";
import type { MediaAdapter } from "../requests/media";

export type FetchResult = FetchResponseResult | FetchErrorResult;

export interface FetchErrorResult {
  type: "client_error";
  url: string;
  message: string;
}

export interface FetchResponseResult {
  type: "response";
  url: string;
  status: number;
  headers: Headers;
  body: ArrayBuffer;
  /** How long the request took, in milliseconds. */
  duration: number;
  /** The media type of `Content-Type`, like `application/json`. */
  mediaType?: string;
  /** The file name from `Content-Disposition`, without directories. */
  fileName?: string;
  /** Decodes the body with the charset of `Content-Type`, UTF-8 by default. */
  text: () => string;
}

export interface Fetcher {
  /** Sends a request to the full URL `url`, without adding the path and query parameters of `data` to it. */
  fetch: (url: string, data: RequestData) => Promise<FetchResult>;
}

export interface BrowserFetcherOptions {
  /** The timeout of a request in seconds. @defaultValue 10 */
  requestTimeout?: number | false;
  proxyUrl?: string;
  /** Forwards cookies in the query of the request when it goes through `proxyUrl`. @defaultValue true */
  proxyForwardCookie?: boolean;
  /** Changes the options of a request before it is sent. */
  onRequestInit?: (requestInit: RequestInit) => RequestInit | Promise<RequestInit>;
}

/** Creates the fetcher of the playground, which sends a request from the browser, or through `proxyUrl`. */
export const createBrowserFetcher: (
  adapters: Record<string, MediaAdapter>,
  options?: BrowserFetcherOptions,
) => Fetcher = createFumadocsFetcher;
