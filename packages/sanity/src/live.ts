// The names that the server and the pages share for the changes of the documents. The plugin and the preview import
// them on the server, and `theme/SanityLive.ts` in the app, so this module holds constants only.

/** The route that the pages post the events of the Live Content API to, and that streams the changes of a preview. */
export const LIVE_ROUTE = "/api/sanity/live";

/** The data route of the pages that follow the changes of the documents. */
export const LIVE_DATA = "/_sanity/live.json";

export interface LiveData {
  /** The URL of the stream of the Live Content API of each dataset with `live`, for the published documents. */
  events?: string[];
}

/**
 * The cookie that tells the pages of a reader in a preview to follow the changes of the documents, which their scripts
 * read, since they can't read the `HttpOnly` cookie of the preview. It holds no secret, and only the cookie of the
 * preview lets a reader in.
 */
export const LIVE_COOKIE = "vuesho-sanity-live";
