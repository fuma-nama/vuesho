import { upgrade } from "@scalar/openapi-upgrader";
import { bundle } from "@vuesho/api-docs/json-schema/bundle";
import type { Document } from "../types";
import { VueshoError } from "vuesho/config";

export async function loadDocument(
  input: string | Document,
  id: string,
  onRead?: (file: string) => void,
): Promise<Document> {
  try {
    // Each document is upgraded to OpenAPI 3.2 before it is bundled. `@scalar/json-magic` follows the reference rules of
    // OpenAPI 2.0 and 3.0 for the documents it bundles, but upgrades none of them.
    return await bundle<Document>(input, {
      onRead,
      transform: (document) =>
        typeof document === "object" && document !== null
          ? upgrade(document as Record<string, unknown>, "3.2", { onIncompatible: "ignore" })
          : document,
    });
  } catch (e) {
    // The document by its ID, with its file or URL.
    const source = typeof input === "string" ? ` "${id}" (${input})` : ` "${id}"`;
    throw new VueshoError(`The OpenAPI document${source} can't be read.`, { cause: e });
  }
}
