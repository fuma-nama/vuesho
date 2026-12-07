import type { Document } from "./types";

export interface OpenAPIDocumentData {
  document: Document;
  proxyUrl?: string;
  oauthRedirectUrl?: string;
}

export const oauthPageKey = "vuesho-openapi-oauth";
export const oauthReturnedKey = "vuesho-openapi-oauth-returned";
