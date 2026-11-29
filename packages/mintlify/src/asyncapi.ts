/**
 * The AsyncAPI pages of a Mintlify project: `createMintlifyAsyncAPI()` gives `@vuesho/asyncapi` the documents of
 * `api.asyncapi` in `docs.json`.
 *
 * @module
 */
import { createAsyncAPI, type AsyncAPIServer, type CreateAsyncAPIOptions } from "@vuesho/asyncapi";
import { readApiDocuments, type ReadMintlifyDocsOptions } from "./docs-json";

type MintlifyAsyncAPIOptions = ReadMintlifyDocsOptions & Partial<CreateAsyncAPIOptions>;

/**
 * Creates the documents of `api.asyncapi` in `docs.json`, for `asyncapiPlugin()` of `@vuesho/asyncapi`, as
 * `createMintlifyAsyncAPI()` of Fumapress does. The options of `createAsyncAPI()` replace those that `docs.json` gives.
 */
export function createMintlifyAsyncAPI(options: MintlifyAsyncAPIOptions = {}): AsyncAPIServer {
  const { path, root, input: given, ...overrides } = options;
  const files: string[] = [];
  const { input } = readApiDocuments("asyncapi", { path, root, input: given }, (file) =>
    files.push(file),
  );
  return createAsyncAPI({
    ...overrides,
    // A built server reads `docs.json` when it starts, so its files go to `onRead` of the documents, whose plugin names
    // them in `serverFiles`.
    input(onRead) {
      files.forEach(onRead);
      return typeof given === "function" ? given(onRead) : (given ?? input);
    },
  });
}
