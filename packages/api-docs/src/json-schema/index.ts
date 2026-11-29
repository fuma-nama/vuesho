import { dereference, type DereferencedShallow } from "@fumadocs/json-schema";
import { createMagicProxy } from "@scalar/json-magic/magic-proxy";

export {
  dereference,
  matches,
  matchesType,
  mergeAllOf,
  sample,
  stringify,
  type Dereferenced,
  type DereferencedShallow,
  type JsonSchema,
  type SampleOptions,
  type StringifyOptions,
} from "@fumadocs/json-schema";
// `dereference()` reads the proxies of `dereferenceBundledDocument()`, so `getRaw` comes from the copy of
// `@scalar/json-magic` that the build bundles with them.
export { getRaw } from "@scalar/json-magic/magic-proxy";
export {
  generateSchemaUI,
  type FieldBase,
  type GenerateSchemaUIOptions,
  type InfoTag,
  type SchemaData,
  type SchemaDataObjectProperty,
  type SchemaUINode,
  type SchemaUIGeneratedData,
} from "./schema-ui";
export {
  SchemaUIProvider,
  useSchemaUI,
  type SchemaPathItem,
  type SchemaUIProviderProps,
  type SchemaUIState,
  type SchemaUnion,
} from "./client";

export interface DereferencedDocument<D> {
  /** The bundled document, with its references. */
  bundled: D;
  /**
   * The document in a magic proxy of `@scalar/json-magic`. Reference Objects stay in it, so `resolve` resolves them
   * lazily.
   */
  dereferenced: D;
  /** Resolves a Reference Object one level deep, merging its sibling keywords. Other values are returned as they are. */
  resolve: <T>(node: T) => DereferencedShallow<T>;
}

// Documents are read-only, so their pages and the UI share one proxy of each.
const dereferenced = new WeakMap<object, DereferencedDocument<object>>();

/** The proxy of a bundled document, which resolves its references as they are read. */
export function dereferenceBundledDocument<D extends object>(bundled: D): DereferencedDocument<D> {
  let doc = dereferenced.get(bundled);
  if (!doc) {
    doc = { bundled, dereferenced: createMagicProxy(bundled as never) as D, resolve: dereference };
    dereferenced.set(bundled, doc);
  }

  return doc as DereferencedDocument<D>;
}
