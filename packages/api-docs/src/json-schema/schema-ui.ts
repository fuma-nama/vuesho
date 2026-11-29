// `generateSchemaUI` of `@fumadocs/json-schema/react` is bundled with the types of Vue. It creates no node itself and
// keeps those of `renderMarkdown` and `renderCodeblock`, where a React element can render in many places. Vue renders a
// VNode in one place only, so it receives renderers that return components, which render a new node each time. Its
// module imports `@fuma-translate/react`, whose React the build replaces with a shim that nothing calls.
import type { JsonSchema } from "@fumadocs/json-schema";
import { generateSchemaUI as generate } from "@fumadocs/json-schema/react";
import { markRaw, type VNodeChild } from "vue";

/**
 * What the Schema UI shows: a text, or a component that renders it, which `RenderNode` of `vuesho/ui/layouts/shared`
 * renders, since Vue renders a VNode in one place only.
 */
export type SchemaUINode = string | number | (() => VNodeChild);

/** A labelled value, a labelled list of values, a custom node, or a schema to open. */
export type InfoTag =
  | {
      label: SchemaUINode;
      value: SchemaUINode;
      /** Renders as a block instead of inline. */
      block?: boolean;
      /** The value is prose, like a Markdown description. */
      prose?: boolean;
    }
  | { label: SchemaUINode; list: string[] }
  | { node: SchemaUINode }
  | {
      label: SchemaUINode;
      value?: SchemaUINode;
      /** Opens the schema `$ref` like the type of a property named `name`. */
      open: { name: string; $ref: string };
    };

export interface FieldBase {
  description?: SchemaUINode;
  infoTags?: InfoTag[];

  typeName: string;
  aliasName: string;

  deprecated?: boolean;
}

export interface SchemaDataObjectProperty {
  name: string;
  $type: string;
  required: boolean;
}

export type SchemaData = FieldBase &
  (
    | {
        type: "primitive";
      }
    | {
        type: "object";
        props: SchemaDataObjectProperty[];
      }
    | {
        type: "array";
        item: {
          $type: string;
        };
      }
    | {
        type: "or";
        items: {
          name: string;
          $type: string;
        }[];
      }
    | {
        type: "and";
        items: {
          name: string;
          $type: string;
        }[];
      }
  );

export interface SchemaUIGeneratedData {
  $root: string;
  /** The data of the schemas by ID, generated when first read. */
  refs: Record<string, SchemaData>;
}

export interface GenerateSchemaUIOptions {
  root: JsonSchema;
  renderMarkdown: (md: string) => VNodeChild;
  renderCodeblock: (opts: { lang: string; code: string }) => VNodeChild;

  /**
   * Includes the properties marked `readOnly`.
   */
  readOnly?: boolean;
  /**
   * Includes the properties marked `writeOnly`.
   */
  writeOnly?: boolean;

  /**
   * Shows example values as tags.
   *
   * @default false
   */
  showExample?: boolean;
  /** The translations of the texts, like `useTranslations().translations` of `vuesho/ui/translate`. */
  translations?: Partial<Record<string, string>>;
}

export function generateSchemaUI(options: GenerateSchemaUIOptions): SchemaUIGeneratedData {
  const { renderMarkdown, renderCodeblock } = options;
  const generated = generate({
    ...options,
    renderMarkdown: (md) => () => renderMarkdown(md),
    renderCodeblock: (opts) => () => renderCodeblock(opts),
  }) as SchemaUIGeneratedData;
  // A UI reads only the schemas it shows, so Vue never makes them reactive, which would read them all through a proxy
  // of its own.
  markRaw(generated.refs);
  return generated;
}
