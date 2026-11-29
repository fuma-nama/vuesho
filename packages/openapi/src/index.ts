/**
 * OpenAPI documents as pages of a site, on the server. `createOpenAPI()` loads the documents and gives the sources of
 * their pages.
 *
 * @module
 */
export {
  createOpenAPI,
  openapiPlugin,
  type CreateOpenAPIOptions,
  type OpenAPIPluginOptions,
  type OpenAPIPluginTypes,
  type OpenAPIServer,
  type OpenAPISourceOptions,
} from "./server";
export {
  createProxy,
  type AllowedOrigins,
  type CreateProxyOptions,
  type Proxy,
  type ProxyOptions,
} from "./proxy";
export type {
  OpenAPIPageProps,
  OperationItem,
  OperationOutput,
  OutputEntry,
  OutputGroup,
  PageOutput,
  PagesBuilder,
  PagesBuilderConfig,
  WebhookItem,
  WebhookOutput,
} from "./pages/builder";
export type {
  CallbackObject,
  Document,
  ExampleObject,
  HttpMethods,
  MediaTypeObject,
  OAuth2SecurityScheme,
  OAuthFlows,
  OperationObject,
  ParameterObject,
  PathItemObject,
  ReferenceObject,
  RequestBodyObject,
  ResponseObject,
  SecuritySchemeObject,
  ServerObject,
  ServerVariableObject,
  TagObject,
} from "./types";
export type { OpenAPIV3_2 } from "./types/openapi";
