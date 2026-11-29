// Copied from `packages/openapi/src/types/openapi.ts` of Fumadocs at `fumadocs-openapi@12.6.7`. That module copies
// https://github.com/scalar/scalar/blob/main/packages/openapi-types/src/openapi-types.ts without its
// `Record<string, unknown>` fallbacks. A document is upgraded to OpenAPI 3.2 when it loads, so the types of OpenAPI 2.0
// and the union of the versions are left out.
export declare namespace OpenAPIV3_2 {
  type Modify<T, R> = Omit<T, keyof R> & R;
  export type PathsWebhooksComponents<T = {}> = {
    paths?: PathsObject<T>;
    webhooks?: Record<string, PathItemObject | ReferenceObject>;
    components?: ComponentsObject;
  };
  export type Document<T = {}> = Modify<
    Omit<OpenAPIV3_1.Document<T>, "paths" | "components" | "webhooks" | "tags">,
    {
      /**
       * Version of the OpenAPI specification
       * @see https://github.com/OAI/OpenAPI-Specification/tree/main/versions
       */
      openapi?: "3.2.0";
      swagger?: never;
      servers?: ServerObject[];
      $self?: string;
      tags?: TagObject[];
    } & (
      | (Pick<PathsWebhooksComponents<T>, "paths"> &
          Omit<Partial<PathsWebhooksComponents<T>>, "paths">)
      | (Pick<PathsWebhooksComponents<T>, "webhooks"> &
          Omit<Partial<PathsWebhooksComponents<T>>, "webhooks">)
      | (Pick<PathsWebhooksComponents<T>, "components"> &
          Omit<Partial<PathsWebhooksComponents<T>>, "components">)
    ) &
      T
  >;
  export type ServerObject = Modify<
    OpenAPIV3_1.ServerObject,
    {
      name?: string;
    }
  >;
  export type PathsObject<T = {}, P extends {} = {}> = Record<
    string,
    (PathItemObject<T> & P) | undefined
  >;
  export type HttpMethods = OpenAPIV3_1.HttpMethods | "query";
  export type PathItemObject<T = {}> = Modify<
    OpenAPIV3_1.PathItemObject<T>,
    {
      [method in HttpMethods]?: OperationObject<T>;
    }
  > & {
    additionalOperations?: Record<string, OperationObject<T>>;
    parameters?: (ReferenceObject | ParameterObject)[];
  };
  export type OperationObject<T = {}> = Modify<
    OpenAPIV3_1.OperationObject<T>,
    {
      parameters?: (ReferenceObject | ParameterObject)[];
      requestBody?: ReferenceObject | RequestBodyObject;
      responses?: ResponsesObject;
      callbacks?: Record<string, ReferenceObject | CallbackObject>;
      servers?: ServerObject[];
    }
  > &
    T;
  export type ParameterStyle = OpenAPIV3_1.ParameterStyle | "cookie";
  export type ParameterLocation = OpenAPIV3_1.ParameterLocation | "querystring";
  export type ParameterObject = Modify<
    OpenAPIV3_1.ParameterObject,
    {
      style?: ParameterStyle;
      in?: ParameterLocation;
      schema?: ReferenceObject | SchemaObject;
      examples?: {
        [media: string]: ReferenceObject | ExampleObject;
      };
    }
  >;
  export type HeaderObject = Modify<
    OpenAPIV3_1.HeaderObject,
    {
      content?: {
        [media: string]: ReferenceObject | MediaTypeObject;
      };
      schema?: ReferenceObject | SchemaObject;
    }
  >;
  export type NonArraySchemaObjectType = OpenAPIV3_1.NonArraySchemaObjectType;
  export type ArraySchemaObjectType = OpenAPIV3_1.ArraySchemaObjectType;
  /**
   * There is no way to tell typescript to require items when type is either 'array' or array containing 'array' type
   * 'items' will be always visible as optional
   * Casting schema object to ArraySchemaObject or NonArraySchemaObject will work fine
   */
  export type SchemaObject = ArraySchemaObject | NonArraySchemaObject | MixedSchemaObject | boolean;
  export type ArraySchemaObject = {
    type?: ArraySchemaObjectType;
    items?: ReferenceObject | SchemaObject;
  } & BaseSchemaObject;
  export type NonArraySchemaObject = {
    type?: NonArraySchemaObjectType;
  } & BaseSchemaObject;
  type MixedSchemaObject = {
    type?: (ArraySchemaObjectType | NonArraySchemaObjectType)[];
    items?: ReferenceObject | SchemaObject;
  } & BaseSchemaObject;
  export type BaseSchemaObject = Modify<
    OpenAPIV3_1.BaseSchemaObject,
    {
      examples?: ExampleObject[];
      discriminator?: DiscriminatorObject;
      xml?: XMLObject;
    }
  >;
  export type DiscriminatorObject = OpenAPIV3_1.DiscriminatorObject & {
    defaultMapping?: string;
  };
  export type XMLNodeType = "element" | "attribute" | "text" | "cdata" | "comment";
  export type XMLObject = Omit<OpenAPIV3_1.XMLObject, "wrapped" | "attribute"> & {
    nodeType?: XMLNodeType;
  };
  export type ReferenceObject = OpenAPIV3_1.ReferenceObject;
  export type ExampleObject = OpenAPIV3_1.ExampleObject & {
    dataValue?: any;
    serializedValue?: string;
  };
  export type MediaTypeObject = Modify<
    OpenAPIV3_1.MediaTypeObject,
    {
      schema?: ReferenceObject | SchemaObject;
      examples?: Record<string, ReferenceObject | ExampleObject>;
      encoding?: {
        [media: string]: EncodingObject;
      };
    }
  > & {
    itemSchema?: ReferenceObject | SchemaObject;
    itemEncoding?: EncodingObject;
    prefixEncoding?: EncodingObject[];
  };
  export type EncodingObject = Modify<
    OpenAPIV3_1.EncodingObject,
    {
      headers?: {
        [header: string]: ReferenceObject | HeaderObject;
      };
    }
  > & {
    encoding?: Record<string, EncodingObject>;
    prefixEncoding?: EncodingObject[];
    itemEncoding?: EncodingObject;
  };
  export type RequestBodyObject = Modify<
    OpenAPIV3_1.RequestBodyObject,
    {
      content?: {
        [media: string]: ReferenceObject | MediaTypeObject;
      };
    }
  >;
  export type ResponsesObject = Record<string, ReferenceObject | ResponseObject>;
  export type ResponseObject = Modify<
    OpenAPIV3_1.ResponseObject,
    {
      headers?: {
        [header: string]: ReferenceObject | HeaderObject;
      };
      content?: {
        [media: string]: ReferenceObject | MediaTypeObject;
      };
      links?: {
        [link: string]: ReferenceObject | LinkObject;
      };
    }
  > & {
    summary?: string;
  };
  export type LinkObject = Modify<
    OpenAPIV3_1.LinkObject,
    {
      server?: ServerObject;
    }
  >;
  export type CallbackObject = Record<string, PathItemObject | ReferenceObject>;
  export type ComponentsObject = Modify<
    OpenAPIV3_1.ComponentsObject,
    {
      schemas?: Record<string, SchemaObject>;
      responses?: Record<string, ReferenceObject | ResponseObject>;
      parameters?: Record<string, ReferenceObject | ParameterObject>;
      examples?: Record<string, ReferenceObject | ExampleObject>;
      requestBodies?: Record<string, ReferenceObject | RequestBodyObject>;
      headers?: Record<string, ReferenceObject | HeaderObject>;
      securitySchemes?: Record<string, ReferenceObject | SecuritySchemeObject>;
      links?: Record<string, ReferenceObject | LinkObject>;
      callbacks?: Record<string, ReferenceObject | CallbackObject>;
      pathItems?: Record<string, ReferenceObject | PathItemObject>;
      mediaTypes?: Record<string, MediaTypeObject | ReferenceObject>;
    }
  >;
  export type SecuritySchemeObject = (
    | HttpSecurityScheme
    | ApiKeySecurityScheme
    | OAuth2SecurityScheme
    | OpenIdSecurityScheme
    | MutualTLSSecurityScheme
  ) & {
    deprecated?: boolean;
  };
  export type HttpSecurityScheme = OpenAPIV3_1.HttpSecurityScheme;
  export type ApiKeySecurityScheme = OpenAPIV3_1.ApiKeySecurityScheme;
  export type OAuthFlows = OpenAPIV3_1.OAuthFlows & {
    deviceAuthorization?: OpenAPIV3.OAuthFlowBase &
      OpenAPIV3.OAuthFlowTokenUrlTrait & {
        deviceAuthorizationUrl?: string;
      };
  };
  export type OAuth2SecurityScheme = Modify<
    OpenAPIV3_1.OAuth2SecurityScheme,
    {
      flows?: OAuthFlows;
    }
  >;
  export type OpenIdSecurityScheme = OpenAPIV3_1.OpenIdSecurityScheme;
  export type MutualTLSSecurityScheme = OpenAPIV3_1.MutualTLSSecurityScheme;
  export type TagObject = OpenAPIV3_1.TagObject & {
    summary?: string;
    parent?: string;
    kind?: string;
  };
}
export declare namespace OpenAPIV3_1 {
  type Modify<T, R> = Omit<T, keyof R> & R;
  export type PathsWebhooksComponents<T = {}> = {
    paths?: PathsObject<T>;
    webhooks?: Record<string, PathItemObject | ReferenceObject>;
    components?: ComponentsObject;
  };
  export type Document<T = {}> = Modify<
    Omit<OpenAPIV3.Document<T>, "paths" | "components">,
    {
      /**
       * Version of the OpenAPI specification
       * @see https://github.com/OAI/OpenAPI-Specification/tree/main/versions
       */
      openapi?: "3.1.0" | "3.1.1" | "3.1.2";
      swagger?: never;
      info?: InfoObject;
      jsonSchemaDialect?: string;
      servers?: ServerObject[];
    } & (
      | (Pick<PathsWebhooksComponents<T>, "paths"> &
          Omit<Partial<PathsWebhooksComponents<T>>, "paths">)
      | (Pick<PathsWebhooksComponents<T>, "webhooks"> &
          Omit<Partial<PathsWebhooksComponents<T>>, "webhooks">)
      | (Pick<PathsWebhooksComponents<T>, "components"> &
          Omit<Partial<PathsWebhooksComponents<T>>, "components">)
    ) &
      T
  >;
  export type InfoObject = Modify<
    OpenAPIV3.InfoObject,
    {
      summary?: string;
      license?: LicenseObject;
    }
  >;
  export type ContactObject = OpenAPIV3.ContactObject;
  export type LicenseObject = Modify<
    OpenAPIV3.LicenseObject,
    {
      identifier?: string;
    }
  >;
  export type ServerObject = Modify<
    OpenAPIV3.ServerObject,
    {
      url?: string;
      description?: string;
      variables?: Record<string, ServerVariableObject>;
    }
  >;
  export type ServerVariableObject = Modify<
    OpenAPIV3.ServerVariableObject,
    {
      enum?: [string, ...string[]];
    }
  >;
  export type PathsObject<T = {}, P extends {} = {}> = Record<
    string,
    (PathItemObject<T> & P) | undefined
  >;
  export type HttpMethods = OpenAPIV3.HttpMethods;
  export type PathItemObject<T = {}> = Modify<
    OpenAPIV3.PathItemObject<T>,
    {
      servers?: ServerObject[];
      parameters?: (ReferenceObject | ParameterObject)[];
    }
  > & {
    [method in HttpMethods]?: OperationObject<T>;
  };
  export type OperationObject<T = {}> = Modify<
    OpenAPIV3.OperationObject<T>,
    {
      parameters?: (ReferenceObject | ParameterObject)[];
      requestBody?: ReferenceObject | RequestBodyObject;
      responses?: ResponsesObject;
      callbacks?: Record<string, ReferenceObject | CallbackObject>;
      servers?: ServerObject[];
    }
  > &
    T;
  export type ExternalDocumentationObject = OpenAPIV3.ExternalDocumentationObject;
  export type ParameterStyle = OpenAPIV3.ParameterStyle;
  export type ParameterLocation = OpenAPIV3.ParameterLocation;
  export type ParameterObject = OpenAPIV3.ParameterObject;
  export type HeaderObject = Modify<
    OpenAPIV3.HeaderObject,
    {
      content?: {
        [media: string]: MediaTypeObject;
      };
    }
  >;
  export type ParameterBaseObject = Modify<
    OpenAPIV3.ParameterBaseObject,
    {
      content?: {
        [media: string]: MediaTypeObject;
      };
    }
  >;
  export type NonArraySchemaObjectType = OpenAPIV3.NonArraySchemaObjectType | "null";
  export type ArraySchemaObjectType = OpenAPIV3.ArraySchemaObjectType;
  /**
   * There is no way to tell typescript to require items when type is either 'array' or array containing 'array' type
   * 'items' will be always visible as optional
   * Casting schema object to ArraySchemaObject or NonArraySchemaObject will work fine
   */
  export type SchemaObject = ArraySchemaObject | NonArraySchemaObject | MixedSchemaObject | boolean;
  export type ArraySchemaObject = {
    type?: ArraySchemaObjectType;
    items?: ReferenceObject | SchemaObject;
  } & BaseSchemaObject;
  export type NonArraySchemaObject = {
    type?: NonArraySchemaObjectType;
  } & BaseSchemaObject;
  type MixedSchemaObject = {
    type?: (ArraySchemaObjectType | NonArraySchemaObjectType)[];
    items?: ReferenceObject | SchemaObject;
  } & BaseSchemaObject;
  export type BaseSchemaObject = Modify<
    Omit<OpenAPIV3.BaseSchemaObject, "nullable">,
    {
      examples?: OpenAPIV3.BaseSchemaObject["example"][];
      exclusiveMinimum?: number;
      exclusiveMaximum?: number;
      contentMediaType?: string;
      $schema?: string;
      additionalProperties?: boolean | ReferenceObject | SchemaObject;
      properties?: {
        [name: string]: ReferenceObject | SchemaObject;
      };
      patternProperties?: {
        [name: string]: ReferenceObject | SchemaObject;
      };
      allOf?: (ReferenceObject | SchemaObject)[];
      oneOf?: (ReferenceObject | SchemaObject)[];
      anyOf?: (ReferenceObject | SchemaObject)[];
      not?: ReferenceObject | SchemaObject;
      discriminator?: DiscriminatorObject;
      externalDocs?: ExternalDocumentationObject;
      xml?: XMLObject;
      const?: any;
    }
  >;
  export type DiscriminatorObject = OpenAPIV3.DiscriminatorObject;
  export type XMLObject = OpenAPIV3.XMLObject;
  export type ReferenceObject = Modify<
    OpenAPIV3.ReferenceObject,
    {
      summary?: string;
      description?: string;
    }
  >;
  export type ExampleObject = OpenAPIV3.ExampleObject;
  export type MediaTypeObject = Modify<
    OpenAPIV3.MediaTypeObject,
    {
      schema?: SchemaObject | ReferenceObject;
      examples?: Record<string, ReferenceObject | ExampleObject>;
    }
  >;
  export type EncodingObject = OpenAPIV3.EncodingObject;
  export type RequestBodyObject = Modify<
    OpenAPIV3.RequestBodyObject,
    {
      content?: {
        [media: string]: MediaTypeObject;
      };
    }
  >;
  export type ResponsesObject = Record<string, ReferenceObject | ResponseObject>;
  export type ResponseObject = Modify<
    OpenAPIV3.ResponseObject,
    {
      headers?: {
        [header: string]: ReferenceObject | HeaderObject;
      };
      content?: {
        [media: string]: MediaTypeObject;
      };
      links?: {
        [link: string]: ReferenceObject | LinkObject;
      };
    }
  >;
  export type LinkObject = Modify<
    OpenAPIV3.LinkObject,
    {
      server?: ServerObject;
    }
  >;
  export type CallbackObject = Record<string, PathItemObject | ReferenceObject>;
  export type SecurityRequirementObject = OpenAPIV3.SecurityRequirementObject;
  export type ComponentsObject = Modify<
    OpenAPIV3.ComponentsObject,
    {
      schemas?: Record<string, SchemaObject>;
      responses?: Record<string, ReferenceObject | ResponseObject>;
      parameters?: Record<string, ReferenceObject | ParameterObject>;
      examples?: Record<string, ReferenceObject | ExampleObject>;
      requestBodies?: Record<string, ReferenceObject | RequestBodyObject>;
      headers?: Record<string, ReferenceObject | HeaderObject>;
      securitySchemes?: Record<string, ReferenceObject | SecuritySchemeObject>;
      links?: Record<string, ReferenceObject | LinkObject>;
      callbacks?: Record<string, ReferenceObject | CallbackObject>;
      pathItems?: Record<string, ReferenceObject | PathItemObject>;
    }
  >;
  export type SecuritySchemeObject = OpenAPIV3.SecuritySchemeObject | MutualTLSSecurityScheme;
  export type HttpSecurityScheme = OpenAPIV3.HttpSecurityScheme;
  export type ApiKeySecurityScheme = OpenAPIV3.ApiKeySecurityScheme;
  export type OAuthFlows = OpenAPIV3.OAuthFlows;
  export type OAuth2SecurityScheme = OpenAPIV3.OAuth2SecurityScheme;
  export type OpenIdSecurityScheme = OpenAPIV3.OpenIdSecurityScheme;
  export type MutualTLSSecurityScheme = {
    type?: "mutualTLS";
    description?: string;
  };
  export type TagObject = OpenAPIV3.TagObject;
}
export declare namespace OpenAPIV3 {
  export type Document<T = {}> = {
    /**
     * Version of the OpenAPI specification
     * @see https://github.com/OAI/OpenAPI-Specification/tree/main/versions
     */
    openapi?: "3.0.0" | "3.0.1" | "3.0.2" | "3.0.3" | "3.0.4";
    swagger?: never;
    info?: InfoObject;
    servers?: ServerObject[];
    paths?: PathsObject<T>;
    components?: ComponentsObject;
    security?: SecurityRequirementObject[];
    tags?: TagObject[];
    externalDocs?: ExternalDocumentationObject;
  } & T;
  export type InfoObject = {
    title?: string;
    description?: string;
    termsOfService?: string;
    contact?: ContactObject;
    license?: LicenseObject;
    version?: string;
  };
  export type ContactObject = {
    name?: string;
    url?: string;
    email?: string;
  };
  export type LicenseObject = {
    name?: string;
    url?: string;
  };
  export type ServerObject = {
    url?: string;
    description?: string;
    variables?: {
      [variable: string]: ServerVariableObject;
    };
  };
  export type ServerVariableObject = {
    enum?: string[] | number[];
    default?: string | number;
    description?: string;
  };
  export type PathsObject<T = {}, P extends {} = {}> = {
    [pattern: string]: (PathItemObject<T> & P) | undefined;
  };
  export type HttpMethods =
    | "get"
    | "put"
    | "post"
    | "delete"
    | "options"
    | "head"
    | "patch"
    | "trace";
  export type PathItemObject<T = {}> = {
    $ref?: string;
    summary?: string;
    description?: string;
    servers?: ServerObject[];
    parameters?: (ReferenceObject | ParameterObject)[];
  } & {
    [method in HttpMethods]?: OperationObject<T>;
  } & T;
  export type OperationObject<T = {}> = {
    tags?: string[];
    summary?: string;
    description?: string;
    externalDocs?: ExternalDocumentationObject;
    operationId?: string;
    parameters?: (ReferenceObject | ParameterObject)[];
    requestBody?: ReferenceObject | RequestBodyObject;
    responses?: ResponsesObject;
    callbacks?: {
      [callback: string]: ReferenceObject | CallbackObject;
    };
    deprecated?: boolean;
    security?: SecurityRequirementObject[];
    servers?: ServerObject[];
  } & T;
  export type ExternalDocumentationObject = {
    description?: string;
    url?: string;
  };
  export type ParameterLocation = "query" | "header" | "path" | "cookie";
  export type ParameterObject = {
    name?: string;
    in?: ParameterLocation;
  } & ParameterBaseObject;
  export type HeaderObject = {} & ParameterBaseObject;
  export type ParameterStyle =
    | "matrix"
    | "label"
    | "form"
    | "simple"
    | "spaceDelimited"
    | "pipeDelimited"
    | "deepObject";
  export type ParameterBaseObject = {
    description?: string;
    required?: boolean;
    deprecated?: boolean;
    allowEmptyValue?: boolean;
    style?: ParameterStyle;
    explode?: boolean;
    allowReserved?: boolean;
    schema?: ReferenceObject | SchemaObject;
    example?: any;
    examples?: {
      [media: string]: ReferenceObject | ExampleObject;
    };
    content?: {
      [media: string]: MediaTypeObject;
    };
  };
  export type NonArraySchemaObjectType = "boolean" | "object" | "number" | "string" | "integer";
  export type ArraySchemaObjectType = "array";
  export type SchemaObject = ArraySchemaObject | NonArraySchemaObject;
  export type ArraySchemaObject = {
    type?: ArraySchemaObjectType;
    items?: ReferenceObject | SchemaObject;
  } & BaseSchemaObject;
  export type NonArraySchemaObject = {
    type?: NonArraySchemaObjectType;
  } & BaseSchemaObject;
  export type BaseSchemaObject = {
    title?: string;
    description?: string;
    format?: string;
    default?: any;
    multipleOf?: number;
    maximum?: number;
    exclusiveMaximum?: boolean;
    minimum?: number;
    exclusiveMinimum?: boolean;
    maxLength?: number;
    minLength?: number;
    pattern?: string;
    additionalProperties?: boolean | ReferenceObject | SchemaObject;
    maxItems?: number;
    minItems?: number;
    uniqueItems?: boolean;
    maxProperties?: number;
    minProperties?: number;
    required?: string[];
    enum?: any[];
    properties?: {
      [name: string]: ReferenceObject | SchemaObject;
    };
    patternProperties?: {
      [name: string]: ReferenceObject | SchemaObject;
    };
    allOf?: (ReferenceObject | SchemaObject)[];
    oneOf?: (ReferenceObject | SchemaObject)[];
    anyOf?: (ReferenceObject | SchemaObject)[];
    not?: ReferenceObject | SchemaObject;
    nullable?: boolean;
    discriminator?: DiscriminatorObject;
    readOnly?: boolean;
    writeOnly?: boolean;
    xml?: XMLObject;
    externalDocs?: ExternalDocumentationObject;
    example?: any;
    deprecated?: boolean;
  };
  export type DiscriminatorObject = {
    propertyName?: string;
    mapping?: {
      [value: string]: string;
    };
  };
  export type XMLObject = {
    name?: string;
    namespace?: string;
    prefix?: string;
    attribute?: boolean;
    wrapped?: boolean;
  };
  export type ReferenceObject = {
    $ref: string;
  };
  export type ExampleObject = {
    summary?: string;
    description?: string;
    value?: any;
    externalValue?: string;
  };
  export type MediaTypeObject = {
    schema?: ReferenceObject | SchemaObject;
    example?: any;
    examples?: {
      [media: string]: ReferenceObject | ExampleObject;
    };
    encoding?: {
      [media: string]: EncodingObject;
    };
  };
  export type EncodingObject = {
    contentType?: string;
    headers?: {
      [header: string]: ReferenceObject | HeaderObject;
    };
    style?: string;
    explode?: boolean;
    allowReserved?: boolean;
  };
  export type RequestBodyObject = {
    description?: string;
    content?: {
      [media: string]: MediaTypeObject;
    };
    required?: boolean;
  };
  export type ResponsesObject = {
    [code: string]: ReferenceObject | ResponseObject;
  };
  export type ResponseObject = {
    description?: string;
    headers?: {
      [header: string]: ReferenceObject | HeaderObject;
    };
    content?: {
      [media: string]: MediaTypeObject;
    };
    links?: {
      [link: string]: ReferenceObject | LinkObject;
    };
  };
  export type LinkObject = {
    operationRef?: string;
    operationId?: string;
    parameters?: {
      [parameter: string]: any;
    };
    requestBody?: any;
    description?: string;
    server?: ServerObject;
  };
  export type CallbackObject = {
    [url: string]: PathItemObject;
  };
  export type SecurityRequirementObject = {
    [name: string]: string[];
  };
  export type ComponentsObject = {
    schemas?: {
      [key: string]: ReferenceObject | SchemaObject;
    };
    responses?: {
      [key: string]: ReferenceObject | ResponseObject;
    };
    parameters?: {
      [key: string]: ReferenceObject | ParameterObject;
    };
    examples?: {
      [key: string]: ReferenceObject | ExampleObject;
    };
    requestBodies?: {
      [key: string]: ReferenceObject | RequestBodyObject;
    };
    headers?: {
      [key: string]: ReferenceObject | HeaderObject;
    };
    securitySchemes?: {
      [key: string]: ReferenceObject | SecuritySchemeObject;
    };
    links?: {
      [key: string]: ReferenceObject | LinkObject;
    };
    callbacks?: {
      [key: string]: ReferenceObject | CallbackObject;
    };
  };
  export type SecuritySchemeObject =
    | HttpSecurityScheme
    | ApiKeySecurityScheme
    | OAuth2SecurityScheme
    | OpenIdSecurityScheme;
  export type HttpSecurityScheme = {
    type?: "http";
    description?: string;
    scheme?: string;
    bearerFormat?: string;
  };
  export type ApiKeySecurityScheme = {
    type?: "apiKey";
    description?: string;
    name?: string;
    in?: string;
  };
  export type OAuthFlowBase = {
    scopes?: {
      [scope: string]: string;
    };
    refreshUrl?: string;
  };
  type OAuthFlowAuthorizationUrlTrait = {
    authorizationUrl?: string;
  };
  export type OAuthFlowTokenUrlTrait = {
    tokenUrl?: string;
  };
  export type OAuthFlows = {
    implicit?: OAuthFlowBase & OAuthFlowAuthorizationUrlTrait;
    password?: OAuthFlowBase & OAuthFlowTokenUrlTrait;
    clientCredentials?: OAuthFlowBase & OAuthFlowTokenUrlTrait;
    authorizationCode?: OAuthFlowBase & OAuthFlowAuthorizationUrlTrait & OAuthFlowTokenUrlTrait;
  };
  export type OAuth2SecurityScheme = {
    type?: "oauth2";
    description?: string;
    flows?: OAuthFlows;
  };
  export type OpenIdSecurityScheme = {
    type?: "openIdConnect";
    description?: string;
    openIdConnectUrl?: string;
  };
  export type TagObject = {
    name?: string;
    description?: string;
    externalDocs?: ExternalDocumentationObject;
  };
}
