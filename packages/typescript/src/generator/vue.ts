import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as TS from "typescript";
import type * as VueComponentMeta from "vue-component-meta";
import { loadTypeScript, readProjectConfig } from "./project";

type VueChecker = ReturnType<typeof VueComponentMeta.createCheckerByJson>;

/** A checker of `vue-component-meta` on the config of the site, which reads components as `vue-tsc` does. */
export interface VueProject {
  ts: typeof TS;
  meta: typeof VueComponentMeta;
  checker: VueChecker;
  /**
   * The files of the site that a program of the checker read, outside `node_modules`. It fails when one of them imports
   * a module TypeScript can't find, like through an alias of another config, since its types would be `any`, which
   * gives no row and no control.
   */
  siteFiles(program: TS.Program): TS.SourceFile[];
}

// TypeScript's codes of a module it can't find, the second with a hint about `moduleResolution`.
const MISSING_MODULE = new Set([2307, 2792]);

/**
 * Creates the checker of the components that `owner`, like `createGenerator()`, reads. Its roots are the module each
 * read adds and the declaration files of the config, which declare the modules and globals the site's code reads, like
 * `env.d.ts` of a Vite project. A config that extends another takes its `include` too, so an empty one keeps the other
 * files of the site out. A module names another as Vite reads it, with the extension of a TypeScript file too.
 */
export function createVueProject(tsconfigPath: string | undefined, owner: string): VueProject {
  const ts = loadTypeScript();
  // Loaded on the first component, since a site's type tables may read no `.vue` file.
  const meta = createRequire(import.meta.url)("vue-component-meta") as typeof VueComponentMeta;

  const { configPath, json } = readProjectConfig(tsconfigPath);
  const root = path.dirname(configPath);
  const { fileNames } = ts.parseJsonConfigFileContent(json, ts.sys, root);
  const checker = meta.createCheckerByJson(
    root,
    {
      ...json,
      compilerOptions: { ...json.compilerOptions, allowImportingTsExtensions: true, noEmit: true },
      files: fileNames.filter((file) => /\.d\.[cm]?ts$/.test(file)),
      include: [],
    },
    { schema: false, printer: { newLine: ts.NewLineKind.LineFeed } },
  );
  const config = path.relative(process.cwd(), configPath);

  return {
    ts,
    meta,
    checker,
    siteFiles(program) {
      const files: TS.SourceFile[] = [];
      for (const sourceFile of program.getSourceFiles()) {
        if (program.isSourceFileDefaultLibrary(sourceFile)) continue;
        if (sourceFile.fileName.split("/").includes("node_modules")) continue;
        if (!existsSync(sourceFile.fileName)) continue;

        const missing = program
          .getSemanticDiagnostics(sourceFile)
          .find((diagnostic) => MISSING_MODULE.has(diagnostic.code));
        if (missing) {
          throw new Error(
            `\`${path.relative(process.cwd(), sourceFile.fileName)}\` imports a module that TypeScript can't find with \`${config}\`: ${ts.flattenDiagnosticMessageText(missing.messageText, "\n")} Set \`tsconfigPath\` of \`${owner}\` to the config that finds it, like \`tsconfig.app.json\`.`,
          );
        }
        files.push(sourceFile);
      }

      return files;
    },
  };
}

/**
 * Infers the type of the props of a component as `inferComponentProps` of `vue-component-meta` does (`lib/helpers.ts`):
 * `$props` of its instance, or the first parameter of a functional component.
 */
export function inferPropsType(checker: TS.TypeChecker, component: TS.Type): TS.Type | undefined {
  for (const signature of component.getConstructSignatures()) {
    const props = signature.getReturnType().getProperty("$props");
    if (props) return checker.getTypeOfSymbol(props);
  }

  const [first] = component.getCallSignatures()[0]?.parameters ?? [];
  return first && checker.getTypeOfSymbol(first);
}

/** Finds the expression a component is exported as, as `getExport` of `vue-component-meta` does (`lib/checker.ts`). */
export function findExport(
  ts: typeof TS,
  checker: TS.TypeChecker,
  sourceFile: TS.SourceFile,
  name: string,
): TS.Expression | undefined {
  const module = checker.getSymbolAtLocation(sourceFile);
  const symbol = module && checker.getExportsOfModule(module).find((item) => item.name === name);
  const declaration = symbol?.valueDeclaration;
  if (!declaration) return;

  if (ts.isExportAssignment(declaration)) return declaration.expression;
  if (ts.isVariableDeclaration(declaration)) return declaration.initializer;
}
