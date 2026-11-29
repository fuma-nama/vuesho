// Copied from `packages/graphql/src/playground/variables.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import {
  isRequiredArgument,
  Kind,
  parse,
  print,
  type DocumentNode,
  type FieldNode,
  type GraphQLField,
  type OperationDefinitionNode,
} from "graphql";
import { argumentFor, variableDefinitionFor } from "../examples/generate";

/**
 * Declares the variables of an operation for the arguments that are set.
 *
 * A playground shows an input for every argument, but a query declares only the ones it uses. An argument set in the
 * form that the document doesn't declare would send a variable nothing references, which servers ignore, so the request
 * would run without it.
 *
 * @param query the document of the query, returned as it is when it can't be parsed, like while it is edited.
 * @param field the operation edited.
 * @param isSet whether an optional argument is set in the form. A required argument is always declared.
 * @param prune also removes the declarations of the arguments that are no longer set. This rewrites the document for
 * the reader, so it is done only when the reader unsets an argument.
 */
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
      // Only the `name: $name` pairs that this generates. A value written by hand is never changed.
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

      if (!prune || !argNode || !isOurs) continue;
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
