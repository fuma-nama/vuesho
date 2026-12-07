import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as TS from "typescript";

const require = createRequire(import.meta.url);

// The generator is synchronous, as the rules of markdown-it that call it are, so TypeScript is required on first use
// rather than imported.
export const loadTypeScript = (): typeof TS => require("typescript") as typeof TS;

export const isInNodeModules = (file: string): boolean => /(^|[\\/])node_modules[\\/]/.test(file);

export interface Project {
  load(file: string, content: string): { program: TS.Program; sourceFile: TS.SourceFile };
}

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

  let root = { file: "", text: "" };
  const parsed = new Map<string, { version: string; sourceFile: TS.SourceFile }>();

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
