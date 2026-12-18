// Copied from `packages/graphql/src/utils/examples.ts` of Fumadocs.

import {
  GraphQLError,
  Kind,
  parse,
  print,
  separateOperations,
  Source,
  TokenKind,
  validate,
  type DocumentNode,
  type FieldNode,
  type FragmentDefinitionNode,
  type GraphQLSchema,
  type OperationDefinitionNode,
} from "graphql";
import { idToTitle } from "@vuesho/api-docs";
import { readGraphQL } from "../schema/load";
import { collectFields, createOperationExample, type OperationExample } from "./generate";

export type OperationExamples = Record<string, OperationExample[]>;

interface ExampleDocument {
  name: string;
  document: DocumentNode;
}

export async function loadExamples(
  input: string[] | Record<string, string[]>,
  schemas: Record<string, { schema: GraphQLSchema }>,
  onRead?: (file: string) => void,
): Promise<Record<string, OperationExamples>> {
  const out: Record<string, OperationExamples> = {};
  for (const id in schemas) out[id] = {};

  function add({ name, document }: ExampleDocument, ids: string[]) {
    const executables = separateOperations(document);

    for (const operation of document.definitions) {
      if (operation.kind !== Kind.OPERATION_DEFINITION) continue;
      if (!operation.name) fail(name, "Example operations must be named.", operation);

      const executable = executables[operation.name.value];
      if (!executable.definitions.includes(operation)) {
        fail(name, `There can be only one operation named "${operation.name.value}".`, operation);
      }
      const used: FragmentDefinitionNode[] = [];
      for (const definition of executable.definitions) {
        if (definition.kind === Kind.FRAGMENT_DEFINITION) used.push(definition);
      }
      const title = idToTitle(operation.name.value);
      const description = getDescription(operation);
      let errors = "";
      let matched = false;

      for (const id of ids) {
        const { schema } = schemas[id];
        const validation = validate(schema, executable);
        const { keys, errors: result } =
          validation.length > 0
            ? { keys: [], errors: validation }
            : getRootFields(schema, operation, used);
        if (result.length > 0) {
          errors += `${errors && "\n\n"}In schema "${id}":\n\n${result.join("\n\n")}`;
          continue;
        }

        if (keys.length === 0) continue;
        let example: OperationExample;
        try {
          example = {
            name: title,
            description,
            ...createOperationExample(schema, operation, used),
          };
        } catch (error) {
          if (!(error instanceof GraphQLError)) throw error;
          errors += `${errors && "\n\n"}In schema "${id}":\n\n${error}`;
          continue;
        }

        matched = true;
        for (const key of keys) (out[id][key] ??= []).push(example);
      }

      if (matched) continue;
      if (errors) throw invalid(name, errors);
      fail(
        name,
        `"${operation.name.value}" selects no root field of the listed schemas.`,
        operation,
      );
    }
  }

  if (Array.isArray(input)) {
    const ids = Object.keys(schemas);
    for (const document of await Promise.all(input.map((each) => loadDocument(each, onRead)))) {
      add(document, ids);
    }
  } else {
    await Promise.all(
      Object.entries(input).map(async ([id, items]) => {
        for (const document of await Promise.all(items.map((each) => loadDocument(each, onRead)))) {
          add(document, [id]);
        }
      }),
    );
  }

  return out;
}

async function loadDocument(
  input: string,
  onRead?: (file: string) => void,
): Promise<ExampleDocument> {
  const text = await readGraphQL(input, onRead);
  const name = text === input ? "GraphQL text" : input;

  try {
    return { name, document: parse(new Source(text, name)) };
  } catch (error) {
    throw invalid(name, String(error));
  }
}

function getRootFields(
  schema: GraphQLSchema,
  operation: OperationDefinitionNode,
  fragments: readonly FragmentDefinitionNode[],
): { keys: string[]; errors: GraphQLError[] } {
  const root = schema.getRootType(operation.operation)!;
  const fields = new Map<string, FieldNode[]>();
  collectFields(schema, root, operation.selectionSet, fragments, fields);

  const keys: string[] = [];
  const errors: GraphQLError[] = [];
  for (const nodes of fields.values()) {
    const name = nodes[0].name.value;
    if (!root.getFields()[name]) continue;
    const key = `${operation.operation}:${name}`;
    if (!keys.includes(key)) keys.push(key);

    for (const node of nodes) {
      for (const arg of node.arguments ?? []) {
        const { value } = arg;
        if (value.kind === Kind.VARIABLE && value.name.value === arg.name.value) continue;
        errors.push(
          new GraphQLError(
            `"${operation.name?.value}" passes ${print(value)} to "${arg.name.value}" of ${root.name}.${name}, use $${arg.name.value} so the playground can edit it.`,
            { nodes: arg },
          ),
        );
      }
    }
  }

  return { keys, errors };
}

function getDescription(operation: OperationDefinitionNode): string | undefined {
  if (operation.description) return operation.description.value || undefined;

  let below = operation.loc!.startToken;
  let token = below.prev;
  let description = "";

  while (
    token?.kind === TokenKind.COMMENT &&
    token.line === below.line - 1 &&
    token.prev!.line < token.line
  ) {
    const line = token.value.startsWith(" ") ? token.value.slice(1) : token.value;
    description = `${line}\n${description}`;
    below = token;
    token = token.prev;
  }

  return description.replace(/^(?:[ \t]*\n)+/, "").trimEnd() || undefined;
}

function fail(name: string, message: string, node: OperationDefinitionNode): never {
  throw invalid(name, String(new GraphQLError(message, { nodes: node })));
}

function invalid(name: string, details: string): Error {
  return new Error(`[Vuesho] Invalid GraphQL example in ${name}:\n\n${details}`);
}
