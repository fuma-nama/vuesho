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

// The files each result read. They stay off the public result, and the plugin adds them to the dependencies of its page.
const filesRead = new WeakMap<GeneratedDoc[], string[]>();

/** The files a result of a generator read, its own file included, and none for a result of another generator. */
export const getFilesRead = (result: GeneratedDoc[]): readonly string[] =>
  filesRead.get(result) ?? [];

/** A generator of tables, with the programs of TypeScript, which it frees once no table comes for a second. */
export function createGenerator(options: GeneratorOptions = {}): Generator {
  const { cache, tsconfigPath } = options;
  const generateCached = createCachedGenerate(cache);
  let project: Project | undefined;
  let vue: VueProject | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;

  /**
   * Runs a table with the programs. Bundlers keep their workers for the whole build, so the programs are freed once
   * tables stop coming, not after each table, since the tables of a page come one after another.
   */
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
      // The key of a result in the cache: what a table reads besides the files it lists, and the options that aren't
      // functions.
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

        // A `.vue` file has its component as its default export.
        const docName = name ?? "default";
        const content = readFileText(fullPath);
        // The table of the props of the component, without the props every component has, like `class`.
        result = generateCached(getCacheKey(content, docName), () =>
          runWithPrograms(() => {
            vue ??= createVueProject(tsconfigPath, "createGenerator()");
            const { ts, checker: meta } = vue;
            // The component is the only root besides the declaration files, as a TypeScript file is in its own program.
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

                // The JSDoc of the prop is read from its symbol, as `vue-component-meta` reads its text, so its links
                // are Markdown. A prop that the props type lacks keeps the text of `vue-component-meta`.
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
                if (!generateOptions.allowInternal && tags.some((tag) => tag.name === "internal"))
                  continue;

                // The default of `withDefaults()` or of a runtime declaration is a tag, unless the JSDoc has one.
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

        // The type a page wrote follows the text of the file, as an export of its own on one line.
        let written: Written | undefined;
        if (type !== undefined) {
          written = {
            from: content.length,
            file: fullPath ? `\`${toRelativePath(fullPath)}\`` : "a file in the working directory",
          };
          if (type.includes("\n")) {
            content += `\n${type}`;
          } else if (type) {
            if (docName === undefined) {
              docName = "$Fumadocs";
              // Each table of a type without a name has an id of its own, which stays while the type does.
              unnamedId = createHash("sha256").update(type).digest("hex").slice(0, 8);
            }
            content += `\nexport type ${docName} = ${type}`;
          }
        }
        if (!docName) return [];

        // A type written alone is the text of a file in the working directory, from where its imports resolve.
        const root = fullPath ?? path.resolve("temp.ts");
        const own = docName;
        // The tables of the export, with the type the page wrote.
        result = generateCached(getCacheKey(content, own), () =>
          runWithPrograms(() => {
            const ts = loadTypeScript();
            project ??= createProject(ts, tsconfigPath);
            const { program, sourceFile } = project.load(root, content);

            // An error of TypeScript in the type the page wrote fails, since a type that doesn't resolve is TypeScript's
            // error type, whose table has no rows. Only that text is checked: the file it follows is the site's code,
            // which the site's own type check reads. A name it doesn't use, which `noUnusedLocals` reports as an error,
            // leaves the table as it is.
            if (written !== undefined) {
              const isError = (diagnostic: TS.Diagnostic) =>
                diagnostic.category === ts.DiagnosticCategory.Error &&
                !diagnostic.reportsUnnecessary &&
                (diagnostic.start ?? 0) >= written.from;
              // A syntax error comes first, and the semantic check, which costs more, runs only without one.
              const error =
                program.getSyntacticDiagnostics(sourceFile).find(isError) ??
                program.getSemanticDiagnostics(sourceFile).find(isError);
              if (error) {
                throw new Error(
                  `\`type\` doesn't type-check: ${ts.flattenDiagnosticMessageText(error.messageText, " ")} Write a type that TypeScript accepts at the end of ${written.file}, from where its imports resolve.`,
                );
              }
            }

            const checker = program.getTypeChecker();
            const docs: GeneratedDoc[] = [];
            const module = checker.getSymbolAtLocation(sourceFile);
            for (const exported of module ? checker.getExportsOfModule(module) : []) {
              if (exported.name !== own) continue;

              const symbol =
                exported.flags & ts.SymbolFlags.Alias
                  ? checker.getAliasedSymbol(exported)
                  : exported;
              const declarations = symbol.declarations ?? [];
              if (declarations.length > 1) {
                console.warn(
                  `The export \`${own}\` of \`${toRelativePath(root)}\` has more than one declaration: the table is of the first.`,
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

              // The entries of the properties of the type, without its computed symbols and private members.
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
                if (!generateOptions.allowInternal && tags.some((tag) => tag.name === "internal"))
                  continue;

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
                id: unnamedId ?? encodeURI(`${path.basename(root)}-${own}`),
                name: own,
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

// A file is named relative to the working directory in an error, like the paths a site writes.
const toRelativePath = (file: string) => path.relative(process.cwd(), file);

/** The type a page wrote, from the offset `from` of the text of the program's root, and the file it follows in an error. */
interface Written {
  from: number;
  file: string;
}

/** The text of a file, or an error that names it relative to the working directory. */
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

// TypeScript's own files are left out, since the cache key holds its version, and so is a root that exists only as
// text, like a type written in a page. A file in `node_modules` was read from disk, so only the other files are
// checked.
function listFilesRead(program: TS.Program): string[] {
  const files: string[] = [];
  for (const file of program.getSourceFiles()) {
    if (program.isSourceFileDefaultLibrary(file)) continue;
    if (!isInNodeModules(file.fileName) && !existsSync(file.fileName)) continue;

    files.push(path.resolve(file.fileName));
  }

  return files;
}

/** Applies the tags that change an entry: `@fumadocsType`, `@remarks`, `@fumadocsHref` and `@deprecated`. */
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
