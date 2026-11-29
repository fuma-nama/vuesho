// What the server gives the app: the data route of a document.
import type { AsyncAPIObject } from "./types";

/** The value of the data route of a document. */
export interface AsyncAPIDocumentData {
  document: AsyncAPIObject;
}
