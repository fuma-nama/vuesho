/**
 * The API pages of a Mintlify project: `createMintlifyOpenAPI()` gives `@vuesho/openapi` the documents of
 * `api.openapi` in `docs.json`.
 *
 * @module
 */
import {
  createOpenAPI,
  type CreateOpenAPIOptions,
  type OpenAPIPluginOptions,
  type OpenAPIServer,
} from "@vuesho/openapi";
import { readApiDocuments, type ReadMintlifyDocsOptions } from "./docs-json";

type MintlifyOpenAPIOptions = ReadMintlifyDocsOptions & Partial<CreateOpenAPIOptions>;

/**
 * Creates the documents of `api.openapi` in `docs.json`, whose sources `openapiPlugin()` of `@vuesho/openapi` renders,
 * and `proxy` for the plugin from `api.playground.proxy`, which is on unless `docs.json` turns it off. The options of
 * `createOpenAPI()` replace those that `docs.json` gives.
 */
export function createMintlifyOpenAPI(
  options: MintlifyOpenAPIOptions = {},
): { openapi: OpenAPIServer } & Pick<OpenAPIPluginOptions, "proxy"> {
  const { path, root, input: given, ...overrides } = options;
  const files: string[] = [];
  const { docs, input } = readApiDocuments("openapi", { path, root, input: given }, (file) =>
    files.push(file),
  );
  return {
    openapi: createOpenAPI({
      ...overrides,
      // A built server reads `docs.json` when it starts, so its files go to `onRead` of the documents, whose plugin
      // names them in `serverFiles`.
      input(onRead) {
        files.forEach(onRead);
        return typeof given === "function" ? given(onRead) : (given ?? input);
      },
    }),
    proxy: docs.api?.playground?.proxy === false ? undefined : true,
  };
}
