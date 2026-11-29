// Copied from `packages/graphql/src/utils/pages.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import * as path from "node:path/posix";
import type { GraphQLField, GraphQLNamedType, GraphQLSchema } from "graphql";
import { idToTitle } from "@vuesho/api-docs";
import {
  getDocumentedTypes,
  getNamedTypeKind,
  OperationKinds,
  type NamedTypeKind,
  type OperationKind,
} from "../schema/schema";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

interface BaseEntry {
  /** The path of the page in the source, with `/`. */
  path: string;
  info: {
    title: string;
    description?: string;
    deprecated?: boolean;
  };
}

export interface OperationItem {
  kind: OperationKind;
  /** The name of the field of the root operation type. */
  name: string;
}

export interface TypeItem {
  kind: NamedTypeKind;
  /** The name of the named type. */
  name: string;
}

/** An operation or a named type that a page shows. */
export type GraphQLPageItem =
  | ({ type: "operation" } & OperationItem)
  | ({ type: "type" } & TypeItem);

export interface OperationOutput extends BaseEntry {
  type: "operation";
  item: OperationItem;
}

export interface TypeOutput extends BaseEntry {
  type: "type";
  item: TypeItem;
}

export interface PageOutput extends BaseEntry {
  type: "page";
  items: GraphQLPageItem[];
}

export interface OutputGroup extends BaseEntry {
  type: "group";
  entries: OutputEntry[];
}

export type OutputEntry = OperationOutput | TypeOutput | PageOutput | OutputGroup;

/** What `toPages()` of `per: "custom"` and the `name` function receive. */
export interface PagesBuilder {
  /** The ID of the schema in `input`. */
  id: string;
  schema: GraphQLSchema;
  /** Adds a page, or a folder of pages. */
  create: (entry: OutputEntry) => void;
}

interface ItemConfig extends BaseConfig {
  /** A page per operation and per named type. @defaultValue "item" */
  per?: "item";
  /**
   * How pages are grouped into folders: `"kind"` by kind, like `queries/`, `mutations/` and `objects/`, `"none"` in no
   * folder, or a function that names an entry's folder.
   *
   * @defaultValue "kind"
   */
  groupBy?:
    | "kind"
    | "none"
    | ((entry: DistributiveOmit<OperationOutput | TypeOutput, "path">) => string);
  /**
   * Generates pages for operations, the fields of the query, mutation and subscription types, or for those a function
   * keeps.
   *
   * @defaultValue true
   */
  includeOperations?:
    | boolean
    | ((kind: OperationKind, field: GraphQLField<unknown, unknown>) => boolean);
  name?: NameFn<OperationOutput | TypeOutput>;
}

interface SchemaConfig extends BaseConfig {
  /** A page per schema, with all its operations and types. */
  per: "file";
  name?: NameFn<PageOutput>;
}

/** How the operations and the types of a schema are arranged into pages. */
export type SchemaToPagesOptions =
  | ItemConfig
  | SchemaConfig
  | {
      /** The pages that `toPages` creates. */
      per: "custom";
      /** Creates the pages of a schema with `builder.create()`. */
      toPages: (builder: PagesBuilder) => void;
    };

type NameFn<Entry extends OutputEntry = OutputEntry> = (
  this: PagesBuilder,
  output: DistributiveOmit<Entry, "path">,
) => string;

interface BaseConfig {
  /**
   * Turns a name into a URL segment. GraphQL names are already URL-safe, so by default a name stays as is, case
   * included.
   */
  slugify?: (name: string) => string;
  /**
   * Documents named types, like objects, interfaces, unions, enums, input objects and scalars, or those a function
   * keeps: on their own pages with `per: "item"`, or on the page with `per: "file"`. Operation pages show the types
   * they use either way.
   *
   * @defaultValue false
   */
  includeTypes?: boolean | ((type: GraphQLNamedType) => boolean);
}

const KindGroups: Record<OperationKind | NamedTypeKind, { path: string; title: string }> = {
  query: { path: "queries", title: "Queries" },
  mutation: { path: "mutations", title: "Mutations" },
  subscription: { path: "subscriptions", title: "Subscriptions" },
  object: { path: "objects", title: "Objects" },
  interface: { path: "interfaces", title: "Interfaces" },
  union: { path: "unions", title: "Unions" },
  enum: { path: "enums", title: "Enums" },
  input: { path: "inputs", title: "Input Objects" },
  scalar: { path: "scalars", title: "Scalars" },
};

export function schemaToPages(
  id: string,
  schema: GraphQLSchema,
  options: SchemaToPagesOptions,
): OutputEntry[] {
  const entries: OutputEntry[] = [];
  const builder: PagesBuilder = {
    id,
    schema,
    create(entry) {
      entries.push(entry);
    },
  };

  if (options.per === "custom") {
    options.toPages(builder);
    return entries;
  }

  const { slugify = (name) => name, includeTypes = false } = options;
  let types = includeTypes ? getDocumentedTypes(schema) : [];
  if (typeof includeTypes === "function") types = types.filter((type) => includeTypes(type));

  if (options.per === "file") {
    // Named after the schema, whose ID is the name of its file in a list of `input`.
    const nameFn: NameFn<PageOutput> = options.name ?? (() => id);

    const items: GraphQLPageItem[] = [];
    for (const kind of OperationKinds) {
      const root = schema.getRootType(kind);
      if (!root) continue;

      for (const field of Object.values(root.getFields())) {
        items.push({ type: "operation", kind, name: field.name });
      }
    }
    for (const type of types) {
      items.push({ type: "type", kind: getNamedTypeKind(type), name: type.name });
    }

    const entry: PageOutput = {
      type: "page",
      path: "",
      info: {
        title: id,
      },
      items,
    };
    entry.path = `${nameFn.call(builder, entry)}.md`;
    builder.create(entry);
    return entries;
  }

  const { groupBy = "kind", includeOperations = true } = options;
  const nameFn: NameFn<OperationOutput | TypeOutput> =
    options.name ?? ((result) => slugify(result.item.name));

  const groups = new Map<string, OutputGroup>();
  const rest: OutputEntry[] = [];

  function place(
    entry: DistributiveOmit<OperationOutput | TypeOutput, "path">,
    kindGroup: { path: string; title: string },
  ) {
    const fileName = `${nameFn.call(builder, entry)}.md`;
    let groupInfo: { path: string; title: string } | undefined;

    if (groupBy === "kind") {
      groupInfo = kindGroup;
    } else if (typeof groupBy === "function") {
      const displayName = groupBy(entry);
      groupInfo = { path: slugify(displayName), title: displayName };
    }

    if (!groupInfo) {
      rest.push({ ...entry, path: fileName } as OutputEntry);
      return;
    }

    let group = groups.get(groupInfo.path);
    if (!group) {
      group = {
        type: "group",
        path: groupInfo.path,
        info: { title: groupInfo.title },
        entries: [],
      };
      groups.set(groupInfo.path, group);
    }

    group.entries.push({
      ...entry,
      path: path.join(groupInfo.path, fileName),
    } as OutputEntry);
  }

  if (includeOperations !== false) {
    for (const kind of OperationKinds) {
      const root = schema.getRootType(kind);
      if (!root) continue;

      for (const field of Object.values(root.getFields())) {
        if (typeof includeOperations === "function" && !includeOperations(kind, field)) continue;

        place(
          {
            type: "operation",
            item: { kind, name: field.name },
            info: {
              title: idToTitle(field.name),
              description: field.description ?? undefined,
              deprecated: field.deprecationReason != null || undefined,
            },
          },
          KindGroups[kind],
        );
      }
    }
  }

  for (const type of types) {
    const kind = getNamedTypeKind(type);

    place(
      {
        type: "type",
        item: { kind, name: type.name },
        info: {
          title: type.name,
          description: type.description ?? undefined,
        },
      },
      KindGroups[kind],
    );
  }

  for (const entry of rest) builder.create(entry);
  // With `kind` grouping, the folders come in the order of the kinds.
  if (groupBy === "kind") {
    for (const { path: groupPath } of Object.values(KindGroups)) {
      const group = groups.get(groupPath);
      if (group) builder.create(group);
    }
  } else {
    for (const group of groups.values()) builder.create(group);
  }

  return entries;
}

/** The props of the body of a GraphQL page, `<GraphQLPage>`. */
export interface GraphQLPageProps {
  /** The ID of the schema in `input`. */
  schema: string;
  /**
   * The key in `createSite()` of the source whose pages have the schema, which a page component in Markdown needs on
   * a site of several sources.
   */
  source?: string;
  /** The operations and types the page shows. */
  items?: GraphQLPageItem[];
  /** Shows each item's title as a heading. */
  showTitle?: boolean;
  /** Shows each item's description as Markdown. */
  showDescription?: boolean;
}

export function getPageProps(
  id: string,
  entry: OperationOutput | TypeOutput | PageOutput,
): GraphQLPageProps {
  if (entry.type === "page") {
    return { schema: id, items: entry.items, showTitle: true, showDescription: true };
  }

  const item: GraphQLPageItem =
    entry.type === "operation"
      ? { type: "operation", ...entry.item }
      : { type: "type", ...entry.item };
  return { schema: id, items: [item], showDescription: true };
}
