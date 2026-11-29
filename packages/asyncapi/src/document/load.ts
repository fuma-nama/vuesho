import { bundle } from "@vuesho/api-docs/json-schema/bundle";
import type { AsyncAPIObject } from "../types";
import { VueshoError } from "vuesho/config";

/** Reads an AsyncAPI 3 document with the files and URLs it references. */
export async function loadDocument(
  input: string | AsyncAPIObject,
  id: string,
  onRead?: (file: string) => void,
): Promise<AsyncAPIObject> {
  // The document by its ID, with its file or URL.
  const source = typeof input === "string" ? ` "${id}" (${input})` : ` "${id}"`;
  const bundled = await bundle<AsyncAPIObject>(input, { onRead }).catch((e: unknown) => {
    throw new VueshoError(`The AsyncAPI document${source} can't be read.`, { cause: e });
  });

  if (!bundled.asyncapi) {
    throw new VueshoError(`The AsyncAPI document${source} has no \`asyncapi\` field.`);
  }
  if (!String(bundled.asyncapi).startsWith("3.")) {
    throw new VueshoError(
      `The AsyncAPI document${source} is AsyncAPI ${bundled.asyncapi}, and only AsyncAPI 3 is supported: convert it with \`npx @asyncapi/cli convert\`.`,
    );
  }

  return bundled;
}
