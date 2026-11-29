import { h } from "vue";
import type { AppShape, Plugin } from "vuesho/config";
import type { Translations as APIDocsTranslations } from "@vuesho/api-docs";
import {
  apiDocumentsPlugin,
  createAPIDocuments,
  type APIDocuments,
  type DocumentInput,
  type SourceOptions,
} from "@vuesho/api-docs/server";
import { KindLabel } from "./ui/components/badge";
import type { Translations } from "./.translations";
import packs from "./.translations/packs.json";
import { loadExamples } from "./examples/load";
import {
  getPageProps,
  schemaToPages,
  type GraphQLPageProps,
  type SchemaToPagesOptions,
} from "./pages/builder";
import { toMarkdown } from "./pages/to-markdown";
import { toStaticData } from "./pages/to-static-data";
import type { GraphQLSchemaData, PlaygroundOptions } from "./route";
import { loadSchema, type GraphQLSchemaInput, type LoadedSchema } from "./schema/load";
import type { NamedTypeKind, OperationKind } from "./schema/schema";
import { VueshoError } from "vuesho/config";

/** What the page tree shows of the item of a page. */
interface InternalGraphQLMeta {
  kind?: OperationKind | NamedTypeKind;
  deprecated?: boolean;
}

export interface CreateGraphQLOptions {
  /**
   * The schemas: a record of IDs to schemas or to functions that return one, or a list of SDL file paths and URLs,
   * whose IDs are their file names or last URL segments without the extension. A schema is SDL text, an SDL file's path
   * or URL, a list of these merged into one schema with their type extensions, an introspection result, or a
   * `GraphQLSchema`. A function gives them when the schemas are created, and calls `onRead` with each local file it
   * reads.
   */
  input: DocumentInput<GraphQLSchemaInput>;
  /**
   * GraphQL documents with example operations: file paths, URLs or GraphQL text. Each named operation is an example for
   * the root fields it selects. A record maps schema IDs to their documents, and a list applies to every schema, so
   * each operation in it must be valid in every schema.
   */
  examples?: string[] | Record<string, string[]>;
  /**
   * The interactive playground of the operations of these schemas, shown on their pages when `url` is set. A URL that is
   * a path of the site, like `/api/graphql`, gets the base path.
   */
  playground?: PlaygroundOptions;
}

/** The options of the sources of `createGraphQL()`, which arrange the schemas into pages. */
export type GraphQLSourceOptions = SchemaToPagesOptions & SourceOptions;

/** The schemas of `createGraphQL()`. */
export type GraphQLServer = APIDocuments<LoadedSchema, GraphQLSourceOptions>;

/**
 * Gives GraphQL schemas and the sources of their pages, which `graphqlPlugin()` renders. A schema loads the first time
 * a source reads it, with its examples.
 */
export function createGraphQL(options: CreateGraphQLOptions): GraphQLServer {
  const { examples = [], playground } = options;
  const documents: GraphQLServer = createAPIDocuments({
    name: "graphql",
    kind: "GraphQL schema",
    input: options.input,
    // An operation of a list of examples belongs to the schemas it is valid in, so the examples of a schema are known
    // once every schema has loaded.
    load: async (input, _id, onRead): Promise<LoadedSchema> => ({
      ...(await loadSchema(input, onRead)),
      examples: {},
      ...(playground && { playground }),
    }),
    async all(schemas, onRead) {
      const loaded = await loadExamples(examples, schemas, onRead);
      const withExamples = Object.entries(schemas).map(([id, schema]) => [
        id,
        { ...schema, examples: loaded[id]! },
      ]);

      return Object.fromEntries(withExamples);
    },
    key: ({ sdl, examples }) => `${JSON.stringify(examples)}\n${sdl}`,
    entries: (id, { schema }, options: GraphQLSourceOptions) => schemaToPages(id, schema, options),
    page(entry, { id }) {
      const props = getPageProps(id, entry);
      // The description of an operation or a type is the description of its page, and a page of several items has
      // theirs in its body.
      if (entry.type !== "page") props.showDescription = false;

      return {
        props,
        meta: {
          kind: entry.type !== "page" ? entry.item.kind : undefined,
          deprecated: entry.info.deprecated,
        } satisfies InternalGraphQLMeta,
      };
    },
  });

  // A record of examples names the schemas of `input` only.
  for (const id of Array.isArray(examples) ? [] : Object.keys(examples)) {
    if (!documents.ids.includes(id)) {
      throw new VueshoError(
        `The schema "${id}" of \`examples\` isn't in \`input\`: give each list of examples the ID of a schema of \`input\`.`,
      );
    }
  }

  return documents;
}

/** Declares the body of the pages of the plugin and the keys of the texts of its UI. */
export type GraphQLPluginTypes = {
  bodies: { graphql: GraphQLPageProps };
  translations: keyof Translations | keyof APIDocsTranslations;
};

export interface GraphQLPluginOptions {
  /** Shows each operation's kind in the page tree, with a line through deprecated ones. @defaultValue true */
  badges?: boolean;
}

/**
 * Renders the pages of every source of `createGraphQL()`, and serves each schema to the pages that render it, with the
 * links between the pages of the schema in their source, in each language.
 */
export function graphqlPlugin<C extends AppShape>({
  badges = true,
}: GraphQLPluginOptions = {}): Plugin<C, GraphQLPluginTypes> {
  return apiDocumentsPlugin<
    C,
    GraphQLPluginTypes,
    LoadedSchema,
    GraphQLPageProps,
    InternalGraphQLMeta
  >({
    name: "graphql",
    theme: "@vuesho/graphql/theme",
    stylesheet: "@vuesho/graphql/css/graphql.css",
    translations: packs,
    badge: badges
      ? (meta) => {
          if (!meta.kind || !operationKinds.has(meta.kind)) return;
          return h(KindLabel, { kind: meta.kind, class: "ms-auto text-xs text-nowrap" });
        }
      : undefined,
    async data(_id, { sdl, examples, playground }, pages): Promise<GraphQLSchemaData> {
      // The pages of the named types and the operations of the schema, which the page localizes.
      const links: GraphQLSchemaData["links"] = { types: {}, operations: {} };
      for (const { path, props } of pages) {
        for (const item of props.items ?? []) {
          if (item.type === "operation") links.operations[`${item.kind}:${item.name}`] = path;
          else links.types[item.name] = path;
        }
      }

      // A path of the site, like the route of a mock endpoint, gets the base path, as a link does.
      const withBase = (url?: string) =>
        url?.startsWith("/") && !url.startsWith("//") ? this.addBasePath(url) : url;
      const own = playground && {
        ...playground,
        url: withBase(playground.url),
        subscriptionUrl: withBase(playground.subscriptionUrl),
      };

      return { sdl, examples, links, ...(own && { playground: own }) };
    },
    staticData: (props, { schema }) => toStaticData(props, schema),
    text: (props, { schema, examples }) => toMarkdown(props, schema, examples),
  });
}

const operationKinds = new Set(["query", "mutation", "subscription"]);
