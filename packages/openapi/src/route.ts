// What the server gives the app: the data route of a document, and the keys of the OAuth page.
import type { Document } from "./types";

/** The value of the data route of a document. */
export interface OpenAPIDocumentData {
  document: Document;
  /** The URL of the proxy for the requests of the playground. */
  proxyUrl?: string;
  /** The URL of the page that OAuth flows redirect to. */
  oauthRedirectUrl?: string;
}

/**
 * The keys of `sessionStorage` that the OAuth page and the playground share: the page that started a flow, and the URL
 * the provider returned to.
 */
export const oauthPageKey = "vuesho-openapi-oauth";
export const oauthReturnedKey = "vuesho-openapi-oauth-returned";
