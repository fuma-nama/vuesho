// The code usages of `@fumadocs/graphql`, which the build bundles from the entry that holds them with its React UI.
// Their types are written here, on those of `@vuesho/api-docs`, so the declarations of the build don't follow the
// types of that entry.
import {
  createCodeUsageGeneratorRegistry as createRegistry,
  registerDefaultCodeUsages as registerDefault,
} from "@fumadocs/graphql/ui";
import type * as Shared from "@vuesho/api-docs";

/** A GraphQL request sent over HTTP POST. */
export interface CodeUsageData {
  /** The GraphQL endpoint. */
  url: string;
  /** The GraphQL document. */
  query: string;
  variables?: Record<string, unknown>;
  /** The headers besides `Content-Type`, like `Authorization`. */
  headers: Record<string, string>;
}

/** Generates the code of a request in a programming language, for `codeUsages`. */
export type CodeUsageGenerator = Shared.CodeUsageGenerator<CodeUsageData>;

export type CodeUsageGeneratorRegistry = Shared.CodeUsageGeneratorRegistry<CodeUsageData>;

export const createCodeUsageGeneratorRegistry: (
  inherit?: CodeUsageGeneratorRegistry,
) => CodeUsageGeneratorRegistry = createRegistry;

/** Adds the generators of `curl`, `js`, `go`, `python`, `java`, `csharp` and `rust`. */
export const registerDefaultCodeUsages: (
  registry: CodeUsageGeneratorRegistry,
) => CodeUsageGeneratorRegistry = registerDefault;
