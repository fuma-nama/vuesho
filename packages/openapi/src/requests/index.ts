/**
 * The requests of an operation, without Vue, for the app and the server: `encodeRequestData()`, which serializes the
 * parameters, and the registry of code usages with the generator of each language. They are those of
 * `fumadocs-openapi`, which the build bundles.
 *
 * @module
 */
export {
  encodeRequestData,
  resolveMediaAdapter,
  type EncodedParameter,
  type EncodedParameterMultiple,
  type RawRequestData,
  type RequestData,
} from "fumadocs-openapi/requests";
export {
  createCodeUsageGeneratorRegistry,
  pathnameFromRequest,
  type CodeUsageGenerator,
  type CodeUsageGeneratorFn,
  type CodeUsageGeneratorRegistry,
  type InlineCodeUsageGenerator,
} from "fumadocs-openapi/requests/generators";
export { registerDefault } from "fumadocs-openapi/requests/generators/all";
export { csharp } from "fumadocs-openapi/requests/generators/csharp";
export { curl } from "fumadocs-openapi/requests/generators/curl";
export { go } from "fumadocs-openapi/requests/generators/go";
export { java } from "fumadocs-openapi/requests/generators/java";
export { javascript } from "fumadocs-openapi/requests/generators/javascript";
export { python } from "fumadocs-openapi/requests/generators/python";
export { ruby } from "fumadocs-openapi/requests/generators/ruby";
export { rust } from "fumadocs-openapi/requests/generators/rust";
export type { MediaAdapter } from "./media";
