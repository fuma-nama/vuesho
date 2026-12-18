// Copied from `packages/graphql/src/playground/variables.ts` of Fumadocs.

import {
  isRequiredArgument,
  Kind,
  parse,
  print,
  visit,
  type DocumentNode,
  type FieldNode,
  type GraphQLField,
  type OperationDefinitionNode,
} from "graphql";
import { argumentFor, variableDefinitionFor } from "../examples/generate";

export function syncOperationVariables(
  query: string,
  field: GraphQLField<unknown, unknown>,
  isSet: (name: string) => boolean,
  { prune = false }: { prune?: boolean } = {},
): string {
  let document: DocumentNode;
  try {
    document = parse(query);
  } catch {
    return query;
  }

  // An argument without a value is left out anyway, so pruning only tidies the document: it keeps a variable whose
  // default is its value, and one that other references need.
  const references = new Map<string, number>();
  if (prune) {
    visit(document, {
      VariableDefinition: () => false,
      Variable(node) {
        references.set(node.name.value, (references.get(node.name.value) ?? 0) + 1);
      },
    });
  }

  let changed = false;
  const definitions = document.definitions.map((definition) => {
    if (definition.kind !== Kind.OPERATION_DEFINITION) return definition;
    const root = definition.selectionSet.selections.find(
      (selection): selection is FieldNode =>
        selection.kind === Kind.FIELD && selection.name.value === field.name,
    );
    if (!root) return definition;

    const args = [...(root.arguments ?? [])];
    const variables = [...(definition.variableDefinitions ?? [])];
    let updated = false;

    for (const arg of field.args) {
      const argIndex = args.findIndex((item) => item.name.value === arg.name);
      const variableIndex = variables.findIndex((item) => item.variable.name.value === arg.name);
      const argNode = argIndex === -1 ? undefined : args[argIndex];
      const isOurs =
        !argNode || (argNode.value.kind === Kind.VARIABLE && argNode.value.name.value === arg.name);

      if (isRequiredArgument(arg) || isSet(arg.name)) {
        if (!isOurs) continue;

        if (!argNode) {
          args.push(argumentFor(arg));
          updated = true;
        }

        if (variableIndex === -1) {
          variables.push(variableDefinitionFor(arg));
          updated = true;
        }

        continue;
      }

      if (
        !prune ||
        !argNode ||
        !isOurs ||
        variables[variableIndex]?.defaultValue ||
        references.get(arg.name)! > 1
      ) {
        continue;
      }
      args.splice(argIndex, 1);
      if (variableIndex !== -1) variables.splice(variableIndex, 1);
      updated = true;
    }

    if (!updated) return definition;
    changed = true;

    return {
      ...definition,
      variableDefinitions: variables,
      selectionSet: {
        ...definition.selectionSet,
        selections: definition.selectionSet.selections.map((selection) =>
          selection === root ? { ...root, arguments: args } : selection,
        ),
      },
    } satisfies OperationDefinitionNode;
  });

  if (!changed) return query;
  return print({ kind: Kind.DOCUMENT, definitions });
}
