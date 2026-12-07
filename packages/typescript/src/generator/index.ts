import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type * as TS from "typescript";
import { version } from "../../package.json";
import { createCachedGenerate, type Generated, type GeneratorCache } from "./cache";
import { toMarkdown } from "./doc-comment";
import { getSimpleForm, type TypeSimplifierOptions } from "./simple-form";
import { createProject, isInNodeModules, loadTypeScript, type Project } from "./project";
import { createVueProject, findExport, inferPropsType, type VueProject } from "./vue";

/** The table of an export: its properties, each an entry. */
export interface GeneratedDoc {
  /**
   * An id from the names of its file and its export, like `button.ts-ButtonProps`, or from the text of a type written
   * without a name.
   */
  id: string;
  name: string;
  description?: string;
  entries: DocEntry[];
}

/** A property of an export. */
export interface DocEntry {
  name: string;
  /** Its JSDoc, as Markdown. */
  description: string;
  /** Its full type. */
  type: string;
  /** A link of its type, from `@fumadocsHref`. */
  typeHref?: string;
  /** Its short type, like `union` or `object`. */
  simplifiedType: string;
  tags: RawTag[];
  required: boolean;
  deprecated: boolean;
}

/** A tag of the JSDoc of a property, like `@defaultValue`, with its text. */
export interface RawTag {
  name: string;
  text: string;
}

interface EntryContext extends GenerateOptions {
  program: TS.Program;
  checker: TS.TypeChecker;
  /** The type of the export, or of the props of a component. */
  type: TS.Type;
  /** The declaration of the export. */
  declaration: TS.Node;
}

/** Changes an entry, with the type and the symbol of its property. */
export type Transformer = (
  this: EntryContext,
  entry: DocEntry,
  propertyType: TS.Type,
  propertySymbol: TS.Symbol,
) => void;

export interface GenerateOptions {
  /** Keeps properties marked `@internal`. @defaultValue false */
  allowInternal?: boolean;
  /** Changes each entry. */
  transform?: Transformer;
  /** How an entry's short type is written. */
  typeSimplifier?: TypeSimplifierOptions;
}

export interface GeneratorOptions {
  /**
   * The `tsconfig.json` of the program, relative to the working directory.
   *
   * @defaultValue "tsconfig.json", or the options of a new Vite project without one
   */
  tsconfigPath?: string;
  /**
   * Keeps the results across builds. A result is generated again when its file, its export, an option that isn't a
   * function, or a file it read changes.
   */
  cache?: GeneratorCache;
}

/** The tables of the exports of TypeScript files, from one program of TypeScript. */
export interface Generator {
  /**
   * The table of the export `name` of the file at `path`, or of `type`: a type, which `name` names (`$Fumadocs` by
   * default), or, on several lines, code after the file whose export `name` is. It fails when `name` is no export.
   */
  generateTypeTable(
    props: { path?: string; name?: string; type?: string },
    options?: GenerateOptions,
  ): GeneratedDoc[];
}

const filesRead = new WeakMap<GeneratedDoc[], string[]>();

export const getFilesRead = (result: GeneratedDoc[]): readonly string[] =>
  filesRead.get(result) ?? [];

/** A generator of tables, with the programs of TypeScript, which it frees once no table comes for a second. */
export function createGenerator(options: GeneratorOptions = {}): Generator {
  const { cache, tsconfigPath } = options;
  const generateCached = createCachedGenerate(cache);
  let project: Project | undefined;
  let vue: VueProject | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;

  // Bundlers keep their workers for the whole build, so the programs are freed once tables stop coming.
  function runWithPrograms<T>(run: () => T): T {
    clearTimeout(idle);
    try {
      return run();
    } finally {
      idle = setTimeout(() => {
        project = undefined;
        vue = undefined;
      }, 1000).unref();
    }
  }

  return {
    generateTypeTable({ path: file, name, type }, generateOptions = {}) {
      const fullPath = file === undefined ? undefined : path.resolve(file);
      const getCacheKey = (content: string, docName: string) => [
        fullPath && toRelativePath(fullPath),
        docName,
        content,
        version,
        loadTypeScript().version,
        tsconfigPath,
        generateOptions.allowInternal ?? false,
      ];

      let result: Generated;
      if (fullPath?.endsWith(".vue")) {
        if (type !== undefined) {
          throw new Error("A table of a `.vue` file is of its props: `type` isn't read there.");
        }

        const docName = name ?? "default";
        const content = readFileText(fullPath);
        result = generateCached(getCacheKey(content, docName), () =>
          runWithPrograms(() => {
            vue ??= createVueProject(tsconfigPath, "createGenerator()");
            const { ts, checker: meta } = vue;
            meta.updateFile(fullPath, content);
            try {
              const program = meta.getProgram()!;
              // Only for its check of the imports: the cache records the files of `listFilesRead()`, `node_modules` included.
              vue.siteFiles(program);

              const component = meta.getComponentMeta(fullPath, docName);
              const checker = program.getTypeChecker();
              const declaration = findExport(
                ts,
                checker,
                program.getSourceFile(fullPath)!,
                docName,
              )!;
              // `vue-component-meta` gives the type of each prop but not its symbol, which `transform` receives.
              const props = inferPropsType(checker, checker.getTypeAtLocation(declaration));
              const context = { ...generateOptions, program, checker, type: props!, declaration };

              const entries: DocEntry[] = [];
              for (const prop of component.props) {
                if (prop.global) continue;

                // `vue-component-meta` gives the JSDoc as text, while the symbol gives its links, which become Markdown.
                const symbol = props?.getProperty(prop.name);
                const { description, tags } = symbol
                  ? {
                      description: toMarkdown(symbol.getDocumentationComment(checker)),
                      tags: symbol
                        .getJsDocTags(checker)
                        .map((tag): RawTag => ({ name: tag.name, text: toMarkdown(tag.text) })),
                    }
                  : {
                      description: prop.description,
                      tags: prop.tags.map((tag): RawTag => ({
                        name: tag.name,
                        text: tag.text ?? "",
                      })),
                    };
                if (!generateOptions.allowInternal && tags.some((tag) => tag.name === "internal")) {
                  continue;
                }

                if (
                  prop.default !== undefined &&
                  !tags.some((tag) => /^default(Value)?$/.test(tag.name))
                ) {
                  tags.push({ name: "default", text: prop.default });
                }

                const type = prop.getTypeObject();
                const entry: DocEntry = {
                  name: prop.name,
                  description,
                  tags,
                  type: prop.type,
                  simplifiedType: getSimpleForm(type, checker, declaration, {
                    ...generateOptions.typeSimplifier,
                    noUndefined: !prop.required,
                  }),
                  required: prop.required,
                  deprecated: false,
                };
                applyTags(entry);

                if (symbol) generateOptions.transform?.call(context, entry, type, symbol);
                entries.push(entry);
              }

              const doc: GeneratedDoc = {
                id: encodeURI(`${path.basename(fullPath)}-${docName}`),
                name: docName === "default" ? path.basename(fullPath, ".vue") : docName,
                description: component.description,
                entries,
              };
              return { docs: [doc], files: listFilesRead(program) };
            } finally {
              meta.deleteFile(fullPath);
            }
          }),
        );
      } else {
        let content = fullPath ? readFileText(fullPath) : "";
        let docName = name;
        let unnamedId: string | undefined;

        let writtenType: WrittenType | undefined;
        if (type !== undefined) {
          writtenType = {
            from: content.length,
            file: fullPath ? `\`${toRelativePath(fullPath)}\`` : "a file in the working directory",
          };
          if (type.includes("\n")) {
            content += `\n${type}`;
          } else if (type) {
            if (docName === undefined) {
              docName = "$Fumadocs";
              unnamedId = createHash("sha256").update(type).digest("hex").slice(0, 8);
            }
            content += `\nexport type ${docName} = ${type}`;
          }
        }
        if (!docName) return [];

        const rootFile = fullPath ?? path.resolve("temp.ts");
        const exportName = docName;
        result = generateCached(getCacheKey(content, exportName), () =>
          runWithPrograms(() => {
            const ts = loadTypeScript();
            project ??= createProject(ts, tsconfigPath);
            const { program, sourceFile } = project.load(rootFile, content);

            // A type that doesn't resolve is TypeScript's error type, whose table has no rows. The file the written type
            // follows is the site's code, which the site's own type check reads.
            if (writtenType !== undefined) {
              const isError = (diagnostic: TS.Diagnostic) =>
                diagnostic.category === ts.DiagnosticCategory.Error &&
                !diagnostic.reportsUnnecessary &&
                (diagnostic.start ?? 0) >= writtenType.from;
              const error =
                program.getSyntacticDiagnostics(sourceFile).find(isError) ??
                program.getSemanticDiagnostics(sourceFile).find(isError);
              if (error) {
                throw new Error(
                  `\`type\` doesn't type-check: ${ts.flattenDiagnosticMessageText(error.messageText, " ")} Write a type that TypeScript accepts at the end of ${writtenType.file}, from where its imports resolve.`,
                );
              }
            }

            const checker = program.getTypeChecker();
            const docs: GeneratedDoc[] = [];
            const module = checker.getSymbolAtLocation(sourceFile);
            for (const exported of module ? checker.getExportsOfModule(module) : []) {
              if (exported.name !== exportName) continue;

              const symbol =
                exported.flags & ts.SymbolFlags.Alias
                  ? checker.getAliasedSymbol(exported)
                  : exported;
              const declarations = symbol.declarations ?? [];
              if (declarations.length > 1) {
                console.warn(
                  `The export \`${exportName}\` of \`${toRelativePath(rootFile)}\` has more than one declaration: the table is of the first.`,
                );
              }
              const declaration = declarations[0];
              if (!declaration) continue;

              const type = checker.getTypeAtLocation(declaration);
              const context: EntryContext = {
                ...generateOptions,
                program,
                checker,
                type,
                declaration,
              };

              const isClass =
                (type.flags & ts.TypeFlags.Object) !== 0 &&
                ((type as TS.ObjectType).objectFlags & ts.ObjectFlags.Class) !== 0;
              const entries: DocEntry[] = [];
              for (const prop of checker.getPropertiesOfType(type)) {
                // TypeScript names computed unique symbol properties with `__@name@id`.
                if (prop.name.startsWith("__@")) continue;
                // TypeScript names a private member of a class (`#name`) with its escaped name (`__#1@#name`).
                if (isClass && (prop.name.startsWith("#") || prop.name.startsWith("__#"))) continue;

                // The property of a module that re-exports a declaration, like one of `typeof import("pkg")` of a
                // bundled `.d.ts`, is an alias, whose JSDoc is that of the declaration.
                const resolved =
                  prop.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(prop) : prop;
                const tags: RawTag[] = resolved
                  .getJsDocTags(checker)
                  .map((tag) => ({ name: tag.name, text: toMarkdown(tag.text) }));
                if (!generateOptions.allowInternal && tags.some((tag) => tag.name === "internal")) {
                  continue;
                }

                const subType = checker.getTypeOfSymbolAtLocation(prop, declaration);
                const optional = (prop.flags & ts.SymbolFlags.Optional) !== 0;
                const entry: DocEntry = {
                  name: prop.name,
                  description: toMarkdown(resolved.getDocumentationComment(checker)),
                  tags,
                  type: checker.typeToString(
                    subType,
                    declaration,
                    ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope |
                      ts.TypeFormatFlags.NoTruncation,
                  ),
                  simplifiedType: getSimpleForm(subType, checker, declaration, {
                    ...generateOptions.typeSimplifier,
                    noUndefined: optional,
                  }),
                  required: !optional,
                  deprecated: false,
                };
                applyTags(entry);
                generateOptions.transform?.call(context, entry, subType, prop);
                entries.push(entry);
              }

              docs.push({
                id: unnamedId ?? encodeURI(`${path.basename(rootFile)}-${exportName}`),
                name: exportName,
                description: toMarkdown(symbol.getDocumentationComment(checker)),
                entries,
              });
            }

            return { docs, files: listFilesRead(program) };
          }),
        );
      }

      const { docs, files } = result;
      const siteFiles = files.filter((file) => !isInNodeModules(file));
      filesRead.set(docs, siteFiles);

      if (name && docs.length === 0) {
        const where = fullPath ? `\`${toRelativePath(fullPath)}\`` : "`type`";
        throw new Error(`\`${name}\` is no export of ${where}.`);
      }

      return docs;
    },
  };
}

const toRelativePath = (file: string) => path.relative(process.cwd(), file);

interface WrittenType {
  from: number;
  file: string;
}

function readFileText(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    const reason =
      (error as NodeJS.ErrnoException).code === "ENOENT"
        ? "doesn't exist"
        : `can't be read: ${(error as Error).message}`;
    throw new Error(`\`${toRelativePath(file)}\` ${reason}.`, { cause: error });
  }
}

// The cache key holds the version of TypeScript, so its own files are left out.
function listFilesRead(program: TS.Program): string[] {
  const files: string[] = [];
  for (const file of program.getSourceFiles()) {
    if (program.isSourceFileDefaultLibrary(file)) continue;
    if (!isInNodeModules(file.fileName) && !existsSync(file.fileName)) continue;

    files.push(path.resolve(file.fileName));
  }

  return files;
}

function applyTags(entry: DocEntry): void {
  for (const tag of entry.tags) {
    switch (tag.name) {
      case "fumadocsType": {
        const match = /`(?<name>.+)`$/.exec(tag.text)?.[1];
        if (match) entry.type = match;
        break;
      }
      case "remarks": {
        const match = /^`(?<name>.+)`/.exec(tag.text)?.[1];
        if (match) entry.simplifiedType = match;
        break;
      }
      case "fumadocsHref": {
        const href = tag.text.trim();
        if (href.length > 0) entry.typeHref = href;
        break;
      }
      case "deprecated":
        entry.deprecated = true;
        break;
    }
  }
}
