import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Node } from "typescript/ast";
import type {
  Checker,
  Diagnostic,
  Project as TsProject,
  Symbol as TsSymbol,
  Type,
} from "typescript/sync";
import { version } from "../../package.json";
import { createCachedGenerate, type Generated, type GeneratorCache } from "./cache";
import { readComponent } from "./component";
import { readDocComment } from "./doc-comment";
import { readRuntimeDefault, readScriptSetupDefaults } from "./defaults";
import { createProject, isInNodeModules, isScript, type Project } from "./project";
import { getSimpleForm, type TypeSimplifierOptions } from "./simple-form";
import { getTypeScriptVersion, loadTypeScript } from "./typescript";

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
  /** The program of TypeScript (`typescript/sync`) that holds the export. */
  project: TsProject;
  checker: Checker;
  /** The type of the export, or of the component. */
  type: Type;
  /** The declaration of the export. */
  declaration: Node;
}

/** Changes an entry, with the type and the symbol of its property. */
export type Transformer = (
  this: EntryContext,
  entry: DocEntry,
  propertyType: Type,
  propertySymbol: TsSymbol,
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
   * The `tsconfig.json` of the program, relative to the working directory. A file of a content mapper of it, like
   * `@vue/content-mapper` for `.vue`, is read through the mapper.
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

/** The tables of the exports of TypeScript files and components, from one program of TypeScript. */
export interface Generator {
  /**
   * The table of the export `name` of the file at `path`, or of `type`: a type, which `name` names (`$Fumadocs` by
   * default), or, on several lines, code after the file whose export `name` is. The table of a component, an export of
   * a file of a content mapper like `.vue` (`default` by default), is of its props. It fails when `name` is no export.
   */
  generateTypeTable(
    props: { path?: string; name?: string; type?: string },
    options?: GenerateOptions,
  ): GeneratedDoc[];
}

const filesRead = new WeakMap<GeneratedDoc[], string[]>();

export const getFilesRead = (result: GeneratedDoc[]): readonly string[] =>
  filesRead.get(result) ?? [];

function getTypeFormat(): number {
  const { TypeFormatFlags } = loadTypeScript();
  return TypeFormatFlags.UseAliasDefinedOutsideCurrentScope | TypeFormatFlags.NoTruncation;
}

/** A generator of tables, with a process of TypeScript, which it stops once no table comes for a second. */
export function createGenerator(options: GeneratorOptions = {}): Generator {
  const { cache, tsconfigPath } = options;
  const generateCached = createCachedGenerate(cache);
  let project: Project | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;

  // The table of a component is of what the content mapper of its file gives, `@vue/content-mapper` for Vue.
  function getMapperVersion(): string | undefined {
    const require = createRequire(path.resolve(tsconfigPath ?? "tsconfig.json"));
    try {
      return (require("@vue/content-mapper/package.json") as { version: string }).version;
    } catch {
      return undefined;
    }
  }

  // Bundlers keep their workers for the whole build, so TypeScript is stopped once tables stop coming.
  function runWithProject<T>(run: (project: Project) => T): T {
    clearTimeout(idle);
    try {
      project ??= createProject(tsconfigPath, "createGenerator()");
      return run(project);
    } finally {
      idle = setTimeout(() => {
        project?.close();
        project = undefined;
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
        getTypeScriptVersion(),
        tsconfigPath,
        generateOptions.allowInternal ?? false,
      ];

      let result: Generated;
      if (fullPath && !isScript(fullPath)) {
        if (type !== undefined) {
          throw new Error(
            `A table of \`${toRelativePath(fullPath)}\` is of the props of a component: \`type\` isn't read there.`,
          );
        }

        const docName = name ?? "default";
        const content = readFileText(fullPath);
        result = generateCached([...getCacheKey(content, docName), getMapperVersion()], () =>
          runWithProject((own) =>
            own.read(fullPath, content, (tsProject, sourceFile) => {
              // Only for its check of the imports: the cache records the files of `listFilesRead()`, `node_modules` included.
              own.siteFiles(tsProject);

              const { checker } = tsProject;
              const module = checker.getSymbolAtLocation(sourceFile);
              const exported = module && checker.getMemberInModuleExports(module, docName);
              if (!exported) return { docs: [], files: listFilesRead(tsProject) };

              const component = readComponent(tsProject, exported);
              if (!component) {
                throw new Error(
                  `\`${docName}\` of \`${toRelativePath(fullPath)}\` is no component.`,
                );
              }

              const defaults =
                docName === "default" && fullPath.endsWith(".vue")
                  ? readScriptSetupDefaults(own, fullPath, content)
                  : undefined;
              const entries: DocEntry[] = [];
              for (const prop of component.props) {
                const { description, tags } = readDocComment(checker, prop.symbol);
                if (!generateOptions.allowInternal && tags.some((tag) => tag.name === "internal")) {
                  continue;
                }

                const value =
                  defaults?.get(prop.symbol.name) ??
                  readRuntimeDefault(prop.symbol.declarations[0]?.resolve(tsProject));
                if (
                  value !== undefined &&
                  !tags.some((tag) => /^default(Value)?$/.test(tag.name))
                ) {
                  tags.push({ name: "default", text: value });
                }

                const entry: DocEntry = {
                  name: prop.symbol.name,
                  description,
                  tags,
                  type: checker.typeToString(prop.type, component.node, getTypeFormat()),
                  simplifiedType: getSimpleForm(prop.type, checker, component.node, {
                    ...generateOptions.typeSimplifier,
                    noUndefined: !prop.required,
                  }),
                  required: prop.required,
                  deprecated: false,
                };
                applyTags(entry);

                const context = {
                  ...generateOptions,
                  project: tsProject,
                  checker,
                  type: checker.getTypeAtLocation(component.node),
                  declaration: component.node,
                };
                generateOptions.transform?.call(context, entry, prop.type, prop.symbol);
                entries.push(entry);
              }

              const doc: GeneratedDoc = {
                id: encodeURI(`${path.basename(fullPath)}-${docName}`),
                name:
                  docName === "default" ? path.basename(fullPath, path.extname(fullPath)) : docName,
                description: readDocComment(checker, component.symbol).description || undefined,
                entries,
              };
              return { docs: [doc], files: listFilesRead(tsProject) };
            }),
          ),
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
          runWithProject((own) =>
            own.read(rootFile, content, (tsProject, sourceFile) => {
              // A type that doesn't resolve is TypeScript's error type, whose table has no rows. The file the written
              // type follows is the site's code, which the site's own type check reads.
              if (writtenType !== undefined) {
                const { DiagnosticCategory, flattenDiagnosticMessage } = loadTypeScript();
                const isError = (diagnostic: Diagnostic) =>
                  diagnostic.category === DiagnosticCategory.Error &&
                  !diagnostic.reportsUnnecessary &&
                  diagnostic.pos >= writtenType.from;
                const { program } = tsProject;
                const error =
                  program.getSyntacticDiagnostics(rootFile).find(isError) ??
                  program.getSemanticDiagnostics(rootFile).find(isError);
                if (error) {
                  throw new Error(
                    `\`type\` doesn't type-check: ${flattenDiagnosticMessage(error, " ")} Write a type that TypeScript accepts at the end of ${writtenType.file}, from where its imports resolve.`,
                  );
                }
              }

              const { SymbolFlags } = loadTypeScript();
              const { checker } = tsProject;
              const docs: GeneratedDoc[] = [];
              const module = checker.getSymbolAtLocation(sourceFile);
              const exported = module && checker.getMemberInModuleExports(module, exportName);
              if (exported) {
                const symbol =
                  exported.flags & SymbolFlags.Alias
                    ? checker.getAliasedSymbol(exported)
                    : exported;
                const declarations = symbol.declarations;
                if (declarations.length > 1) {
                  console.warn(
                    `The export \`${exportName}\` of \`${toRelativePath(rootFile)}\` has more than one declaration: the table is of the first.`,
                  );
                }
                const declaration = declarations[0]?.resolve(tsProject);
                if (declaration) {
                  const type = checker.getTypeAtLocation(declaration);
                  const context: EntryContext = {
                    ...generateOptions,
                    project: tsProject,
                    checker,
                    type,
                    declaration,
                  };
                  docs.push({
                    id: unnamedId ?? encodeURI(`${path.basename(rootFile)}-${exportName}`),
                    name: exportName,
                    description: readDocComment(checker, symbol).description,
                    entries: generateEntries(context),
                  });
                }
              }

              return { docs, files: listFilesRead(tsProject) };
            }),
          ),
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

function generateEntries(context: EntryContext): DocEntry[] {
  const { ObjectFlags, SymbolFlags, isObjectType } = loadTypeScript();
  const { checker, type, declaration } = context;
  const isClass = isObjectType(type) && (type.objectFlags & ObjectFlags.Class) !== 0;
  const entries: DocEntry[] = [];

  for (const prop of checker.getPropertiesOfType(type)) {
    // TypeScript names computed unique symbol properties with `__@name@id`.
    if (prop.name.startsWith("__@")) continue;
    if (isClass && prop.name.startsWith("#")) continue;

    // The property of a module that re-exports a declaration, like one of `typeof import("pkg")` of a bundled `.d.ts`,
    // is an alias, whose JSDoc is that of the declaration.
    const resolved = prop.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(prop) : prop;
    const { description, tags } = readDocComment(checker, resolved, type);
    if (!context.allowInternal && tags.some((tag) => tag.name === "internal")) continue;

    const subType = checker.getTypeOfSymbolAtLocation(prop, declaration);
    const optional = (prop.flags & SymbolFlags.Optional) !== 0;
    const entry: DocEntry = {
      name: prop.name,
      description,
      tags,
      type: checker.typeToString(subType, declaration, getTypeFormat()),
      simplifiedType: getSimpleForm(subType, checker, declaration, {
        ...context.typeSimplifier,
        noUndefined: optional,
      }),
      required: !optional,
      deprecated: false,
    };
    applyTags(entry);
    context.transform?.call(context, entry, subType, prop);
    entries.push(entry);
  }

  return entries;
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

// The cache key holds the version of TypeScript, so its own files are left out. A file of the program that isn't on
// disk, like a written type, is left out too.
function listFilesRead({ program }: TsProject): string[] {
  const files: string[] = [];
  for (const file of program.getSourceFileNames()) {
    if (
      isInNodeModules(file)
        ? program.getSourceFileMetadata(file)?.isDefaultLibrary
        : !existsSync(file)
    ) {
      continue;
    }

    files.push(path.resolve(file));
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
