import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as TS from "typescript";

const require = createRequire(import.meta.url);

/**
 * TypeScript is loaded on first use, so a config that imports this package without generating a table doesn't pay for
 * it. The generator is synchronous, as the rules of markdown-it that call it are, so TypeScript is required rather than
 * imported.
 */
export const loadTypeScript = (): typeof TS => require("typescript") as typeof TS;

/**
 * Whether a file is in `node_modules`. Such a file is taken as unchanged while the process runs: development doesn't
 * edit it, and no page depends on it.
 */
export const isInNodeModules = (file: string): boolean => /(^|[\\/])node_modules[\\/]/.test(file);

export interface Project {
  /**
   * Gives a program whose only root is `file`, with `content` as its text. A program of every file loaded so far would
   * cost more to build and to check with each table.
   */
  load(file: string, content: string): { program: TS.Program; sourceFile: TS.SourceFile };
}

/**
 * The config of a program without roots, as JSON of a `tsconfig.json`: one that extends the `tsconfig.json` of the
 * working directory, or `tsconfigPath`, or, without one, the options of a new Vite project. The program of a table and
 * the checker of `vue-component-meta` read it, each adding the one file it reads.
 */
export function readProjectConfig(tsconfigPath?: string): {
  configPath: string;
  json: { compilerOptions?: object; files: string[] };
} {
  const configPath = path.resolve(tsconfigPath ?? "tsconfig.json");
  const json =
    tsconfigPath !== undefined || existsSync(configPath)
      ? { extends: configPath, files: [] }
      : {
          compilerOptions: {
            target: "ESNext",
            module: "ESNext",
            moduleResolution: "Bundler",
            strict: true,
            skipLibCheck: true,
            jsx: "preserve",
          },
          files: [],
        };
  return { configPath, json };
}

// TypeScript's code of a config whose `files` is empty, which a program without roots has on purpose.
const EMPTY_FILES = 18002;

/** The project of the tables of TypeScript files, on the config of `readProjectConfig()`. */
export function createProject(ts: typeof TS, tsconfigPath?: string): Project {
  const { configPath, json } = readProjectConfig(tsconfigPath);
  const config = ts.parseJsonConfigFileContent(json, ts.sys, path.dirname(configPath));
  const problem = config.errors.find((error) => error.code !== EMPTY_FILES);
  if (problem) {
    throw new Error(
      `\`${configPath}\` can't be read: ${ts.flattenDiagnosticMessageText(problem.messageText, "\n")}`,
    );
  }

  const options: TS.CompilerOptions = { ...config.options, noEmit: true };
  const host = ts.createCompilerHost(options, true);
  const readFile = host.readFile.bind(host);
  const fileExists = host.fileExists.bind(host);

  // The root's text comes from the caller, since it can be a type written in a page, after the text of a file or alone.
  let root = { file: "", text: "" };
  // A parsed file is reused while it is unchanged, so each program after the first parses only what changed: the root
  // when its text changes, a file in `node_modules` never, and any other file when its modification time or size
  // changes.
  const parsed = new Map<string, { version: string; sourceFile: TS.SourceFile }>();

  /** A string that changes when the file changes, or `undefined` for a file that doesn't exist. */
  function getVersion(file: string): string | undefined {
    if (file === root.file) return root.text;
    if (isInNodeModules(file)) return "";

    const stat = statSync(file, { throwIfNoEntry: false });
    return stat && `${stat.mtimeMs}:${stat.size}`;
  }

  host.readFile = (file) => (path.resolve(file) === root.file ? root.text : readFile(file));
  host.fileExists = (file) => path.resolve(file) === root.file || fileExists(file);
  host.getSourceFile = (file, languageVersion) => {
    const version = getVersion(path.resolve(file));
    if (version === undefined) return;

    const cached = parsed.get(file);
    if (cached?.version === version) return cached.sourceFile;

    const text = host.readFile(file);
    if (text === undefined) return;

    const sourceFile = ts.createSourceFile(file, text, languageVersion, true);
    parsed.set(file, { version, sourceFile });
    return sourceFile;
  };

  // A program of another root resolves every import again, unless its host shares the resolutions, which hold while
  // the project lives.
  const resolutions = ts.createModuleResolutionCache(
    host.getCurrentDirectory(),
    host.getCanonicalFileName,
    options,
  );
  host.getModuleResolutionCache = () => resolutions;
  host.resolveModuleNameLiterals = (literals, containingFile, redirected, compilerOptions, from) =>
    literals.map((literal) =>
      ts.resolveModuleName(
        literal.text,
        containingFile,
        compilerOptions,
        host,
        resolutions,
        redirected,
        ts.getModeForUsageLocation(from, literal, compilerOptions),
      ),
    );

  let program: TS.Program | undefined;

  return {
    load(file, content) {
      root = { file, text: content };
      program = ts.createProgram({ rootNames: [file], options, host, oldProgram: program });
      const sourceFile = program.getSourceFile(file);
      if (!sourceFile) throw new Error(`\`${file}\` can't be loaded into TypeScript.`);

      return { program, sourceFile };
    },
  };
}
