import { createRequire } from "node:module";
import type * as Ast from "typescript/ast";
import type * as Fs from "typescript/fs";
import type * as Sync from "typescript/sync";

/** The modules of the API of TypeScript 7 that reading a program takes: its syntax, its process and its files. */
export type TypeScript = typeof Ast & typeof Sync & Pick<typeof Fs, "createFileSystemLayer">;

const require = createRequire(import.meta.url);
let typescript: TypeScript | undefined;

// The app of the site bundles its config, which lists the plugins, so TypeScript, which only the build runs, is
// required on first use rather than imported.
export function loadTypeScript(): TypeScript {
  typescript ??= {
    ...(require("typescript/ast") as typeof Ast),
    ...(require("typescript/sync") as typeof Sync),
    createFileSystemLayer: (require("typescript/fs") as typeof Fs).createFileSystemLayer,
  };
  return typescript;
}

/** The version of TypeScript, which a cached result is of. */
export const getTypeScriptVersion = (): string =>
  (require("typescript/package.json") as { version: string }).version;
