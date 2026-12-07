export const LIVE_ROUTE = "/api/sanity/live";

export const LIVE_DATA = "/_sanity/live.json";

export interface LiveData {
  events?: string[];
}

// Tells the scripts of a page in a preview to follow its changes, since they can't read the `HttpOnly` cookie of the
// preview. It holds no secret: only the cookie of the preview lets a reader in.
export const LIVE_COOKIE = "vuesho-sanity-live";
