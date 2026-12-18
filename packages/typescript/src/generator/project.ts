import { existsSync } from "node:fs";
import path from "node:path";
import type { SourceFile } from "typescript/ast";
import type { Snapshot, Project as TsProject } from "typescript/sync";
import { loadTypeScript } from "./typescript";

export const isInNodeModules = (file: string): boolean => /(^|[\\/])node_modules[\\/]/.test(file);

/** A file that TypeScript reads itself, rather than through a content mapper. */
export const isScript = (file: string): boolean => /\.[cm]?[jt]sx?$/.test(file);

/** A program of TypeScript on the config of the site, which reads a file of a content mapper, like `.vue`, through it. */
export interface Project {
  /** The config of the site, relative to the working directory, or `undefined` without one. */
  readonly config: string | undefined;
  /**
   * Reads `file`, with `content` in place of the file on disk, in a program of it, the modules it imports and the
   * declaration files of the config, like `env.d.ts`. The program is released at the next read. It fails when the
   * config lists no content mapper of `file`, or of a file it imports, like `.vue`.
   */
  read<T>(
    file: string,
    content: string | undefined,
    read: (project: TsProject, sourceFile: SourceFile) => T,
  ): T;
  /**
   * The files of the site that a program read, outside `node_modules`. It fails when one of them imports a module
   * TypeScript can't find, like through an alias of another config, since its types would be `any`, which gives no
   * row or control.
   */
  siteFiles(project: TsProject): string[];
  /** Parses `text` as the file `fileName`, for `read` to read its syntax. */
  parse<T>(fileName: string, text: string, read: (sourceFile: SourceFile) => T): T;
  /** Stops the process of TypeScript. */
  close(): void;
}

// The options of a new Vite project, for a site without a config.
const DEFAULT_COMPILER_OPTIONS = {
  target: "ESNext",
  module: "ESNext",
  moduleResolution: "Bundler",
  strict: true,
  skipLibCheck: true,
  jsx: "preserve",
};

// TypeScript's codes of a module it can't find, the second with a hint about `moduleResolution`.
const MISSING_MODULE = new Set([2307, 2792]);

// TypeScript's codes of a config whose files are none, which a program of one file doesn't need.
const NO_INPUTS = new Set([18002, 18003]);

/**
 * Creates a program on `tsconfigPath`, or on `tsconfig.json` of the working directory when there is one, for `owner`,
 * like `createGenerator()`, which its errors name. Its content mappers run, as the site's own type check runs them.
 */
export function createProject(tsconfigPath: string | undefined, owner: string): Project {
  const configPath = path.resolve(tsconfigPath ?? "tsconfig.json");
  const hasConfig = tsconfigPath !== undefined || existsSync(configPath);
  const config = hasConfig ? path.relative(process.cwd(), configPath) : undefined;
  const { API, createFileSystemLayer, flattenDiagnosticMessage } = loadTypeScript();
  const api = new API({ cwd: process.cwd(), runExternalCode: true });

  let declarationFiles: string[] = [];
  if (hasConfig) {
    try {
      const parsed = api.parseConfigFile(configPath);
      const problem = parsed.errors.find((error) => !NO_INPUTS.has(error.code));
      if (problem) throw new Error(flattenDiagnosticMessage(problem, "\n"));
      declarationFiles = parsed.fileNames.filter((file) => /\.d\.[cm]?ts$/.test(file));
    } catch (error) {
      api.close();
      throw new Error(`\`${config}\` can't be read: ${(error as Error).message}`, { cause: error });
    }
  }

  // A config of the program only, beside the site's to extend it, which is never written to disk.
  const programConfig = path.join(path.dirname(configPath), "tsconfig.vuesho-typescript.json");
  const compilerOptions = {
    ...(hasConfig ? undefined : DEFAULT_COMPILER_OPTIONS),
    // A module names another as Vite reads it, with the extension of a TypeScript file too.
    allowImportingTsExtensions: true,
    noEmit: true,
  };

  let snapshot: Snapshot | undefined;

  return {
    config,
    read(file, content, read) {
      const json = {
        extends: hasConfig ? configPath : undefined,
        compilerOptions,
        files: [file, ...declarationFiles],
        include: [],
      };
      const files: [string, string][] = [[programConfig, JSON.stringify(json)]];
      if (content !== undefined) files.push([file, content]);

      // A new snapshot each time, since a snapshot keeps the files of the one it updates, like a past `content`. The last
      // one is released after the next opens, so that TypeScript and the content mappers reuse its project.
      const previous = snapshot;
      snapshot = api.createSnapshot({
        fileSystem: createFileSystemLayer(files),
        openProjects: [programConfig],
      });
      previous?.dispose();

      const project = snapshot.getConfiguredProject(programConfig)!;
      const sourceFile = project.program.getSourceFile(file);
      const unread = !sourceFile ? file : findUnreadImport(project, sourceFile);
      if (unread) {
        throw new Error(
          `TypeScript can't read \`${path.relative(process.cwd(), unread)}\` with ${config ? `\`${config}\`` : "no `tsconfig.json`"}: list the content mapper of its files in \`contentMappers\` of the config, like \`@vue/content-mapper\` for \`.vue\`.`,
        );
      }

      return read(project, sourceFile!);
    },
    siteFiles({ program }) {
      const files: string[] = [];
      for (const file of program.getSourceFileNames()) {
        if (isInNodeModules(file) || !existsSync(file)) continue;

        const missing = program
          .getSemanticDiagnostics(file)
          .find((diagnostic) => MISSING_MODULE.has(diagnostic.code));
        if (missing) {
          throw new Error(
            `\`${path.relative(process.cwd(), file)}\` imports a module that TypeScript can't find with \`${config ?? "tsconfig.json"}\`: ${flattenDiagnosticMessage(missing, "\n")} Set \`tsconfigPath\` of \`${owner}\` to the config that finds it, like \`tsconfig.app.json\`.`,
          );
        }
        files.push(path.resolve(file));
      }

      return files;
    },
    parse(fileName, text, read) {
      const parsed = api.createSourceFile(fileName, text);
      try {
        return read(parsed.sourceFile);
      } finally {
        parsed.dispose();
      }
    },
    close() {
      snapshot?.dispose();
      api.close();
    },
  };
}

/**
 * A file that `sourceFile` imports with a relative path, which exists, but no content mapper reads, like `./Button.vue`
 * of a config without the mapper of `.vue`. A module that a declaration file declares, like `*.svg`, is read.
 */
function findUnreadImport(project: TsProject, sourceFile: SourceFile): string | undefined {
  const { isImportDeclaration, isStringLiteral } = loadTypeScript();
  for (const statement of sourceFile.statements) {
    if (!isImportDeclaration(statement) || !isStringLiteral(statement.moduleSpecifier)) continue;

    const specifier = statement.moduleSpecifier.text;
    if (!specifier.startsWith(".") || isScript(specifier)) continue;

    const target = path.resolve(path.dirname(sourceFile.fileName), specifier);
    if (existsSync(target) && !project.checker.getSymbolAtLocation(statement.moduleSpecifier)) {
      return target;
    }
  }
}
