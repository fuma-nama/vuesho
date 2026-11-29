import type { Component, VNodeChild } from "vue";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import type { FieldKey } from "@vuesho/stf";
import type { ParameterObject } from "../types";
import type { FetchResult } from "fumadocs-openapi/playground";
import type { PlaygroundOptions, RequestBodyInfo } from "./use-playground";

export interface ParameterFieldContext {
  /** Renders the default input of the parameter. `schema` replaces its schema, like an `enum` of values loaded at runtime. */
  renderDefault: (schema?: JsonSchema) => VNodeChild;
}

/** The props of the component that shows the result of a request. */
export interface ResultDisplayProps {
  data: FetchResult;
  reset: () => void;
}

export interface PlaygroundClientOptions extends PlaygroundOptions {
  /** Custom components inside the interactive playground. */
  components?: {
    ResultDisplay?: Component<ResultDisplayProps>;
  };

  /**
   * Renders the input for one of the endpoint's parameters. Return `undefined` to keep the default input.
   *
   * `ctx.renderDefault(schema)` renders the default input with another schema, like an `enum` of values loaded at
   * runtime. To update values, use `Custom.useController()` from `@vuesho/openapi/ui/playground/client`. The
   * `json-schema-typed` package types the schemas.
   */
  renderParameterField?: (
    fieldName: FieldKey,
    param: ParameterObject,
    ctx: ParameterFieldContext,
  ) => VNodeChild | undefined;

  /** Renders the input for the endpoint's body. @see renderParameterField for how to customize it */
  renderBodyField?: (fieldName: "body", info: RequestBodyInfo) => VNodeChild;
}
