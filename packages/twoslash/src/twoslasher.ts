// Ported from `packages/twoslash/src/twoslasher.ts` of Fumadocs, with Vue files through `@vue/content-mapper` and the
// `showEmit` notations of Twoslash.
import {
  API,
  CompletionItemKind,
  flattenDiagnosticMessage,
  NodeBuilderFlags,
  SignatureKind,
  SymbolFlags,
  SymbolFormatFlags,
  TypeFormatFlags,
  type Checker,
  type Diagnostic,
  type EmitOutputFile,
  type Printer,
  type Project,
  type Signature,
  type Snapshot,
  type Symbol,
  type Type,
} from "typescript/sync";
import {
  NodeFlags,
  SyntaxKind,
  type CallExpression,
  type Expression,
  type Node,
  type NodeArray,
  type PropertyAccessExpression,
  type SourceFile,
  SpanMap,
  SpanMapFeature,
  SpanMapFidelity,
} from "typescript/ast";
import { createFileSystemLayer } from "typescript/fs";
import {
  createPositionConverter,
  defaultHandbookOptions,
  findCutNotations,
  findFlagNotations,
  findQueryMarkers,
  isInRange,
  isInRanges,
  removeCodeRanges,
  removeNotations,
  resolveNodePositions,
  splitFiles,
  TwoslashError,
  validateCodeForErrors,
  type CompletionEntry,
  type HandbookOptions,
  type NodeError,
  type NodeHover,
  type NodeWithoutPosition,
  type Notations,
  type PositionConverter,
  type TwoslashNode,
  type VirtualFile,
} from "./notations";
import { createRequire } from "node:module";
import path from "node:path";
import { peerDependencies, version } from "../package.json";

export type ExtraFiles = Record<string, string | { prepend?: string; append?: string }>;

export interface TwoslasherOptions {
  /**
   * Code blocks are analyzed as in-memory files in the `.twoslash` directory of it, modules are resolved from there.
   *
   * @defaultValue process.cwd()
   */
  cwd?: string;
  /**
   * Compiler options in `tsconfig.json` form.
   */
  compilerOptions?: Record<string, unknown>;
  handbookOptions?: Partial<HandbookOptions>;
  /**
   * `// @[tag]` notations to display as custom tags, instead of compiler flags
   *
   * @defaultValue ['annotate', 'log', 'warn', 'error']
   */
  customTags?: string[];
  /**
   * Extra files to be added next to the code block, or prepended/appended to existing files
   */
  extraFiles?: ExtraFiles;
}

export interface TwoslashReturn {
  /** the code with notations removed */
  code: string;
  nodes: TwoslashNode[];
  /** the language of `code` when it isn't the block's, like `js` for `// @showEmit` */
  extension?: string;
}

export interface Twoslasher {
  (code: string, extension?: string): TwoslashReturn;
  /**
   * Analyze the code block together with other blocks prepared in the same tick, in one snapshot of the TypeScript project.
   *
   * The result is returned by the following synchronous call with the same code.
   */
  prepare(code: string, extension?: string): Promise<void>;
}

const defaultCompilerOptions = {
  strict: true,
  module: "esnext",
  target: "esnext",
  moduleResolution: "bundler",
  moduleDetection: "force",
  jsx: "preserve",
  jsxImportSource: "vue",
  esModuleInterop: true,
  allowJs: true,
  skipLibCheck: true,
};

const supportedExtensions = ["ts", "tsx", "js", "jsx", "vue"];
// TypeScript's code of a content mapper that doesn't resolve
const MISSING_CONTENT_MAPPER = 18075;
export const defaultCustomTags = ["annotate", "log", "warn", "error"];
/** the time to wait for other code blocks to join a batch */
const batchDelay = 10;
/** also used as node builder flags, which share the values */
const typeFlags =
  TypeFormatFlags.UseAliasDefinedOutsideCurrentScope | TypeFormatFlags.MultilineObjectLiterals;
// the flags of quick info in TypeScript
const signatureFlags =
  typeFlags |
  TypeFormatFlags.WriteCallStyleSignature |
  TypeFormatFlags.WriteTypeArgumentsOfSignature;
const symbolFlags =
  SymbolFormatFlags.WriteTypeParametersOrArguments |
  SymbolFormatFlags.UseOnlyExternalAliasing |
  SymbolFormatFlags.AllowAnyNodeKind |
  SymbolFormatFlags.UseAliasDefinedOutsideCurrentScope;
/** longer types are truncated by the checker */
const maxTypeLength = 500;

const completionKinds: Partial<Record<CompletionItemKind, string>> = {
  [CompletionItemKind.Method]: "method",
  [CompletionItemKind.Function]: "function",
  [CompletionItemKind.Constructor]: "constructor",
  [CompletionItemKind.Field]: "property",
  [CompletionItemKind.Property]: "property",
  [CompletionItemKind.Class]: "class",
  [CompletionItemKind.Interface]: "interface",
  [CompletionItemKind.Module]: "module",
  [CompletionItemKind.Constant]: "string",
};

interface Identifier {
  node: Node;
  /** position in the file */
  pos: number;
  text: string;
}

function getIdentifiers(sourceFile: SourceFile): Identifier[] {
  const out: Identifier[] = [];
  function walk(node: Node) {
    node.forEachChild((child) => {
      // missing identifiers are parsed as empty ones
      if (child.kind === SyntaxKind.Identifier && child.end > child.pos) {
        const pos = child.getStart();
        out.push({ node: child, pos, text: sourceFile.text.slice(pos, child.end) });
      }
      walk(child);
    });
  }
  walk(sourceFile);
  return out;
}

function qualifiedName(checker: Checker, symbol: Symbol, location: Node): string {
  const name = checker.symbolToString(symbol, location, undefined, symbolFlags);
  return symbol.flags & SymbolFlags.Optional ? `${name}?` : name;
}

function variableKeyword(symbol: Symbol): string {
  // binding elements in destructuring are nested in the parameter or variable declaration
  let declaration: Node | undefined = symbol.valueDeclaration?.resolve();
  while (
    declaration &&
    declaration.kind !== SyntaxKind.Parameter &&
    declaration.kind !== SyntaxKind.VariableDeclaration
  ) {
    declaration = declaration.parent;
  }
  if (!declaration) return "var";
  if (declaration.kind === SyntaxKind.Parameter) return "(parameter)";
  const flags = declaration.parent.flags;
  if (flags & NodeFlags.Const) return "const";
  if (flags & NodeFlags.Let) return "let";
  if (flags & NodeFlags.Using) return "using";
  return "var";
}

/**
 * The call expression the identifier is invoking, if any
 */
function getCall(node: Node): CallExpression | undefined {
  let callee = node;
  const parent = node.parent as PropertyAccessExpression;
  if (parent.kind === SyntaxKind.PropertyAccessExpression && parent.name === node) callee = parent;
  const call = callee.parent as CallExpression;
  const isCall = call.kind === SyntaxKind.CallExpression || call.kind === SyntaxKind.NewExpression;
  return isCall && call.expression === callee ? call : undefined;
}

/**
 * The object literal the identifier is a key of, if any
 */
function getObjectLiteral(node: Node): Expression | undefined {
  const parent = node.parent as { name?: Node; parent: Node };
  const isKey =
    parent.name === node &&
    (parent.parent.kind === SyntaxKind.ObjectLiteralExpression ||
      parent.parent.kind === SyntaxKind.JsxAttributes);
  return isKey ? (parent.parent as Expression) : undefined;
}

function printType(
  checker: Checker,
  printer: Printer,
  type: Type,
  location?: Node,
  flags = typeFlags,
): string {
  const text = checker.typeToString(type, location, flags | TypeFormatFlags.NoTruncation);
  if (text.length <= maxTypeLength) return text;
  // `typeToString` cuts truncated types at 320 characters
  const node = checker.typeToTypeNode(type, location, flags | NodeBuilderFlags.IgnoreErrors);
  return node ? printer.printNode(node) : text;
}

function printSignature(
  checker: Checker,
  printer: Printer,
  signature: Signature,
  location: Node,
): string {
  const text = checker.signatureToString(
    signature,
    location,
    signatureFlags | TypeFormatFlags.NoTruncation,
  );
  if (text.length <= maxTypeLength) return text;
  const node = checker.signatureToSignatureDeclaration(
    signature,
    SyntaxKind.MethodSignature,
    location,
    typeFlags | NodeBuilderFlags.IgnoreErrors,
  );
  return node ? printer.printNode(node).replace(/;$/, "") : text;
}

/**
 * Approximate the display string of quick info, the TypeScript API doesn't provide it.
 */
function describeSymbol(
  checker: Checker,
  printer: Printer,
  symbol: Symbol,
  type: Type,
  identifier: Identifier,
  call: CallExpression | undefined,
  typeToString: (type: Type) => string,
): string {
  const { flags } = symbol;
  const { node } = identifier;
  const name = symbol.name === "default" ? identifier.text : symbol.name;

  if (flags & SymbolFlags.Variable) {
    return `${variableKeyword(symbol)} ${name}: ${typeToString(type)}`;
  }

  if (flags & (SymbolFlags.Function | SymbolFlags.Method)) {
    const signatures = checker.getSignaturesOfType(type, SignatureKind.Call);
    const resolved = call && checker.getResolvedSignature(call);
    const signature = resolved && !checker.isUnknownSignature(resolved) ? resolved : signatures[0];

    if (signature) {
      const head =
        flags & SymbolFlags.Method
          ? `(method) ${qualifiedName(checker, symbol, node)}`
          : `function ${name}`;
      const overloads = signatures.length - 1;
      let text = head + printSignature(checker, printer, signature, node);
      if (overloads > 0) text += ` (+${overloads} overload${overloads > 1 ? "s" : ""})`;
      return text;
    }
  }

  if (flags & SymbolFlags.Enum) return `enum ${name}`;
  if (flags & SymbolFlags.Module) {
    // file modules are only displayed by their import
    if (symbol.declarations[0]?.kind === SyntaxKind.SourceFile) return "";
    return `${name.startsWith('"') ? "module" : "namespace"} ${name}`;
  }

  if (flags & (SymbolFlags.Class | SymbolFlags.Interface | SymbolFlags.TypeAlias)) {
    const declaration = symbol.declarations[0]?.resolve() as { typeParameters?: NodeArray<Node> };
    let text = name;
    if (declaration?.typeParameters?.length) {
      text += `<${declaration.typeParameters.map((param) => printer.printNode(param)).join(", ")}>`;
    }

    if (flags & SymbolFlags.Class) return `class ${text}`;
    if (flags & SymbolFlags.Interface) return `interface ${text}`;
    const declared = checker.getDeclaredTypeOfSymbol(symbol);
    return `type ${text} = ${printType(checker, printer, declared, node, typeFlags | TypeFormatFlags.InTypeAlias)}`;
  }
  if (flags & SymbolFlags.TypeParameter) return `(type parameter) ${name}`;

  let head: string;
  if (flags & (SymbolFlags.Property | SymbolFlags.Accessor)) {
    head = `(property) ${qualifiedName(checker, symbol, node)}`;
  } else if (flags & SymbolFlags.EnumMember) {
    head = `(enum member) ${qualifiedName(checker, symbol, node)}`;
    if (type.isLiteralType()) return `${head} = ${JSON.stringify(type.value)}`;
  } else head = name;

  return `${head}: ${typeToString(type)}`;
}

/** an identifier at its range in the code block */
interface Name {
  identifier: Identifier;
  start: number;
  length: number;
}

/** a set of compiler options, and the project of blocks using it */
interface Config {
  /** the compiler options in `tsconfig.json` form */
  compilerOptions: Record<string, unknown>;
  errors: Diagnostic[];
  /** the config of its project, which is never written to disk */
  path: string;
}

interface Block {
  key: string;
  /** number of calls waiting for the result */
  refs: number;
  code: string;
  config: Config;
  notations: Notations;
  /** files of the code block supported by the compiler */
  files: VirtualFile[];
  /** files outside of the code block */
  extraFiles: [filename: string, content: string][];
  pc: PositionConverter;
}

export function createTwoslasher(options: TwoslasherOptions = {}): Twoslasher {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const root = `${path.join(cwd, ".twoslash").replaceAll("\\", "/")}/`;
  /** configs by compiler options in `tsconfig.json` form */
  const configs = new Map<string, Config>();
  /** content of the files in the last batch */
  let files = new Map<string, string>();
  const results = new Map<string, { refs: number; value?: TwoslashReturn; error?: unknown }>();
  const pending = new Map<string, Block>();
  let scheduled: Promise<void> | undefined;
  let api: API | undefined;
  let snapshot: Snapshot | undefined;
  /** the configs of the projects open in the snapshot */
  let opened: string[] = [];

  /** directory of the block at `index` of a batch, the block is placed in a stable slot to keep the root files unchanged */
  const slot = (index: number) => `${root}${index}/`;

  function parse(code: string, extension: string): Block {
    const { customTags = defaultCustomTags, extraFiles = {} } = options;
    const notations: Notations = {
      compilerOptions: { ...defaultCompilerOptions, ...options.compilerOptions },
      handbookOptions: { ...defaultHandbookOptions, ...options.handbookOptions },
      tags: [],
      removals: [],
      queries: [],
      completions: [],
      highlights: [],
    };
    findFlagNotations(code, customTags, notations);
    findCutNotations(code, notations.removals);
    const pc = createPositionConverter(code);
    findQueryMarkers(code, pc, notations);

    const compilerOptions = JSON.stringify(notations.compilerOptions);
    let config = configs.get(compilerOptions);
    if (!config) {
      // TypeScript runs the content mapper of Vue files
      api ??= new API({ cwd, runExternalCode: true });
      // `files` keeps cwd from being globbed, its emptiness is reported as error 18002
      const parsed = api.parseJsonConfigFileContent(
        { compilerOptions: notations.compilerOptions, files: [] },
        { configDirectory: cwd },
      );
      config = {
        compilerOptions: notations.compilerOptions,
        errors: parsed.errors.filter((error) => error.code !== 18002),
        path: path.join(cwd, `tsconfig.twoslash-${configs.size}.json`),
      };
      configs.set(compilerOptions, config);
    }
    if (config.errors.length > 0 && !notations.handbookOptions.noErrorValidation) {
      throw new TwoslashError(
        "Invalid compiler options",
        config.errors.map((d) => d.text).join("\n"),
        "Check the inline compiler flags in the code block.",
      );
    }

    const files = splitFiles(code, `index.${extension}`).filter(
      (file) =>
        supportedExtensions.includes(file.extension) ||
        (file.extension === "json" && !!notations.compilerOptions.resolveJsonModule),
    );
    for (const file of files) {
      // it could shadow a project file, which a later batch would hide by removing it
      if (file.filename.split(/[/\\]/).includes("..")) {
        throw new TwoslashError(
          "Invalid filename",
          `${file.filename} is outside of the code block directory.`,
        );
      }
    }
    const extra: Block["extraFiles"] = [];
    for (const [filename, value] of Object.entries(extraFiles)) {
      const file = files.find((file) => file.filename === filename);
      if (!file) {
        const content =
          typeof value === "string" ? value : (value.prepend ?? "") + (value.append ?? "");
        extra.push([filename, content]);
      } else if (typeof value !== "string") {
        Object.assign(file, value);
      }
    }

    return {
      key: getKey(code, extension),
      refs: 1,
      code,
      config,
      notations,
      files,
      extraFiles: extra,
      pc,
    };
  }

  /**
   * Load the blocks into the projects of their configs, in one snapshot
   */
  function open(blocks: Block[]): Snapshot {
    const next = new Map<string, string>();
    const roots = new Map<Config, string[]>();
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i]!;
      const dir = slot(i);
      const rootFiles = roots.get(block.config) ?? [];
      roots.set(block.config, rootFiles);
      for (const file of block.files) {
        // the layer rejects two spellings of a path, like `./index.ts` and `index.ts`
        const filePath = path.posix.join(dir, file.filename);
        next.set(filePath, (file.prepend ?? "") + file.content + (file.append ?? ""));
        rootFiles.push(filePath);
      }
      for (const [filename, content] of block.extraFiles) {
        const filePath = path.posix.join(dir, filename);
        next.set(filePath, content);
        rootFiles.push(filePath);
      }
    }
    for (const [config, rootFiles] of roots) {
      const contentMappers = rootFiles.some((file) => file.endsWith(".vue"))
        ? [{ package: "@vue/content-mapper" }]
        : undefined;
      next.set(
        config.path,
        JSON.stringify({
          compilerOptions: config.compilerOptions,
          files: rootFiles,
          contentMappers,
        }),
      );
    }

    const changed: [string, string][] = [];
    for (const [file, content] of next) {
      if (files.get(file) !== content) changed.push([file, content]);
    }
    // stale files of previous blocks must not be imported
    const removedPaths: string[] = [];
    for (const file of files.keys()) {
      if (!next.has(file)) removedPaths.push(file);
    }
    const openProjects = Array.from(roots.keys(), (config) => config.path);

    snapshot ??= api!.createSnapshot({
      userPreferences: { includeCompletionsForModuleExports: false },
    });
    const updated = snapshot.update({
      fileSystem: createFileSystemLayer(changed, { removedPaths }),
      openProjects,
      closeProjects: opened.filter((config) => !openProjects.includes(config)),
    });
    snapshot.dispose();
    snapshot = updated;
    opened = openProjects;
    files = next;
    return snapshot;
  }

  function run(blocks: Block[]) {
    const snapshot = open(blocks);
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i]!;
      try {
        const project = snapshot.getConfiguredProject(block.config.path)!;
        const value = analyze(block, project, api!.printer, slot(i), options);
        results.set(block.key, { refs: block.refs, value });
      } catch (error) {
        results.set(block.key, { refs: block.refs, error });
      }
    }
    if (pending.size === 0) release();
  }

  function release() {
    api?.close();
    snapshot = undefined;
    api = undefined;
    configs.clear();
    files = new Map();
    opened = [];
  }

  function twoslasher(code: string, extension = "ts"): TwoslashReturn {
    const key = getKey(code, extension);
    let result = results.get(key);
    if (!result) {
      run([pending.get(key) ?? parse(code, extension)]);
      pending.delete(key);
      result = results.get(key)!;
    }
    if (--result.refs <= 0) results.delete(key);
    if (result.value) return result.value;
    throw result.error;
  }

  twoslasher.prepare = (code: string, extension = "ts"): Promise<void> => {
    const key = getKey(code, extension);
    const result = results.get(key);
    if (result) {
      result.refs++;
      return Promise.resolve();
    }
    const block = pending.get(key);
    if (block) {
      block.refs++;
    } else {
      try {
        pending.set(key, parse(code, extension));
      } catch (error) {
        results.set(key, { refs: 1, error });
        return Promise.resolve();
      }
    }

    return (scheduled ??= new Promise((resolve, reject) => {
      // collect the blocks of documents being compiled concurrently
      setTimeout(() => {
        const blocks = Array.from(pending.values());
        pending.clear();
        scheduled = undefined;
        try {
          run(blocks);
          resolve();
        } catch (error) {
          reject(error as Error);
        }
      }, batchDelay);
    }));
  };

  return twoslasher;
}

/** The versions that the result of a block depends on, which a cache keys it on. */
export function getTwoslasherVersions(
  code: string,
  extension: string,
  { cwd = process.cwd() }: TwoslasherOptions = {},
): string[] {
  const typescript = createRequire(import.meta.url)("typescript/package.json") as {
    version: string;
  };
  const versions = [`@vuesho/twoslash@${version}`, `typescript@${typescript.version}`];
  if (splitFiles(code, `index.${extension}`).some((file) => file.extension === "vue")) {
    let mapper = "missing";
    try {
      const require = createRequire(path.join(path.resolve(cwd), "package.json"));
      mapper = (require("@vue/content-mapper/package.json") as { version: string }).version;
    } catch {}
    versions.push(`@vue/content-mapper@${mapper}`);
  }
  return versions;
}

function getKey(code: string, extension: string): string {
  return `${extension}\0${code}`;
}

function analyze(
  block: Block,
  project: Project,
  printer: Printer,
  dir: string,
  { customTags = defaultCustomTags }: TwoslasherOptions,
): TwoslashReturn {
  const { code, notations, pc } = block;
  const { handbookOptions, removals } = notations;
  let nodes: NodeWithoutPosition[] = [...notations.tags];
  const isInRemoval = (index: number) =>
    index >= code.length || index < 0 || isInRanges(index, removals, false);

  const { checker, program, languageService } = project;
  const getPath = (file: VirtualFile): string => dir + file.filename;

  if (block.files.some((file) => file.extension === "vue")) {
    const missing = program
      .getConfigFileParsingDiagnostics()
      .find((diagnostic) => diagnostic.code === MISSING_CONTENT_MAPPER);
    if (missing) {
      throw new TwoslashError(
        "Missing @vue/content-mapper",
        `A \`vue\` code block is read by \`@vue/content-mapper\`: ${flattenDiagnosticMessage(missing, "\n")}`,
        `Install it with \`npm i -D @vue/content-mapper@${peerDependencies["@vue/content-mapper"].replace(/^\^/, "")}\`.`,
      );
    }
  }

  /** the source file of a Vue file is the code TypeScript checks, with the map of its positions to the file */
  const sourceFiles = new Map<VirtualFile, SourceFile | undefined>();
  function getSourceFile(file: VirtualFile): SourceFile | undefined {
    if (!sourceFiles.has(file)) sourceFiles.set(file, program.getSourceFile(getPath(file)));
    return sourceFiles.get(file);
  }
  const identifiersMap = new Map<VirtualFile, Identifier[]>();
  function getIdentifiersOfFile(file: VirtualFile): Identifier[] {
    let identifiers = identifiersMap.get(file);
    if (!identifiers) {
      const sourceFile = getSourceFile(file);
      identifiers = sourceFile ? getIdentifiers(sourceFile) : [];
      identifiersMap.set(file, identifiers);
    }
    return identifiers;
  }
  function getFileAtPosition(pos: number): VirtualFile | undefined {
    return block.files.find((i) => isInRange(pos, [i.offset, i.offset + i.content.length]));
  }
  /** position in the original file -> position in the code block */
  function fromFile(file: VirtualFile, position: number): number {
    return position - (file.prepend?.length ?? 0) + file.offset;
  }
  /** position in the code block -> position in the file, if the file has the code with `feature` */
  function toFile(
    file: VirtualFile,
    position: number,
    feature: SpanMapFeature,
  ): number | undefined {
    const original = position - file.offset + (file.prepend?.length ?? 0);
    const spanMap = getSourceFile(file)?.spanMap;
    if (!spanMap) return original;

    const [mapped] = spanMap.originalToVirtualPositions(original, feature);
    return mapped && SpanMap.isExact(mapped.fidelity) ? mapped.position : undefined;
  }
  /** identifiers of the file at their range in the code block, one for each place */
  function getNamesInCode(file: VirtualFile): Name[] {
    const spanMap = getSourceFile(file)?.spanMap;
    const out: Name[] = [];
    const starts = new Set<number>();
    for (const identifier of getIdentifiersOfFile(file)) {
      let range = { pos: identifier.pos, end: identifier.pos + identifier.text.length };
      if (spanMap) {
        const original = spanMap.virtualToOriginalSpanForFeature(range, SpanMapFeature.Hover);
        if (original.fidelity === SpanMapFidelity.None) continue;
        range = original.range;
      }
      const start = fromFile(file, range.pos);
      if (starts.has(start)) continue;
      starts.add(start);
      out.push({ identifier, start, length: range.end - range.pos });
    }
    return out;
  }

  const typeStrings = new Map<number, string>();
  function typeToString(type: Type): string {
    let text = typeStrings.get(type.id);
    if (text === undefined) {
      text = printType(checker, printer, type);
      typeStrings.set(type.id, text);
    }
    return text;
  }

  const described = new Map<string, string>();
  const symbolDocs = new Map<number, Pick<NodeHover, "docs" | "tags">>();
  function getHover(
    { identifier, start, length }: Name,
    symbol: Symbol,
    type: Type,
  ): NodeWithoutPosition<NodeHover> {
    const { node } = identifier;
    let target = symbol;
    if (symbol.flags & SymbolFlags.Alias) {
      target = checker.getAliasedSymbol(symbol);
    } else {
      // keys of object literals should display the property of contextual type, it contains the docs
      const literal = getObjectLiteral(node);
      let contextual = literal && checker.getContextualType(literal);
      if (contextual) contextual = checker.getNonNullableType(contextual);
      const property = contextual && checker.getPropertyOfType(contextual, symbol.name);
      // for unions, only properties shared by all members are meaningful
      if (
        contextual &&
        property &&
        (!contextual.isUnionType() || property.declarations.length === 1)
      ) {
        target = property;
        type = checker.getTypeOfSymbol(property);
      }
    }

    const call = getCall(node);
    // a call displays its own resolved signature, so each call site gets its own entry
    const key = `${target.id}:${type.id}:${call ? call.pos : -1}`;
    let text = described.get(key);
    if (text === undefined) {
      text = describeSymbol(checker, printer, target, type, identifier, call, typeToString);
      described.set(key, text);
    }
    if (symbol.flags & SymbolFlags.Alias) {
      // call sites display the resolved signature without keyword
      if (call) text = text.replace(/^function /, "");
      text = text ? `(alias) ${text}\nimport ${symbol.name}` : `import ${symbol.name}`;
    }

    let docs = symbolDocs.get(target.id);
    if (!docs) {
      const tags = checker.getJsDocTagsOfSymbol(target);
      docs = {
        docs: checker.getDocumentationCommentOfSymbol(target) || undefined,
        tags: tags.length > 0 ? tags.map((tag) => [tag.name, tag.text]) : undefined,
      };
      symbolDocs.set(target.id, docs);
    }

    const name = code.slice(start, start + length);
    return { type: "hover", text, ...docs, start, length, target: name };
  }

  /**
   * Resolve symbols & types of identifiers in one batch
   */
  function getHovers(file: VirtualFile, names: Name[]) {
    const positions: number[] = [];
    const nodes: Node[] = [];
    for (const { identifier } of names) {
      positions.push(identifier.pos);
      nodes.push(identifier.node);
    }
    const symbols = checker.getSymbolAtPosition(getPath(file), positions);
    const types = checker.getTypeAtLocation(nodes);
    const out: NodeWithoutPosition<NodeHover>[] = [];
    for (let i = 0; i < names.length; i++) {
      const symbol = symbols[i];
      if (symbol) out.push(getHover(names[i]!, symbol, types[i]!));
    }
    return out;
  }

  if (!handbookOptions.noStaticSemanticInfo) {
    for (const file of block.files) {
      const names: Name[] = [];
      for (const name of getNamesInCode(file)) {
        if (isInRemoval(name.start)) continue;
        names.push(name);
      }
      nodes.push(...getHovers(file, names));
    }
  }

  for (const query of notations.queries) {
    const file = getFileAtPosition(query);
    if (isInRemoval(query) || !file) {
      throw new TwoslashError(
        "Invalid quick info query",
        `The request on line ${pc.indexToPos(query).line + 2} for quickinfo via ^? is in a removal range.`,
        "This is likely that the positioning is off.",
      );
    }
    const name = getNamesInCode(file).find(({ start, length }) =>
      isInRange(query, [start, start + length]),
    );
    const hover = name ? getHovers(file, [name])[0] : undefined;
    if (!hover) {
      throw new TwoslashError(
        "Invalid quick info query",
        `The request on line ${pc.indexToPos(query).line + 2} in ${file.filename} for quickinfo via ^? returned nothing from the compiler.`,
        "This is likely that the positioning is off.",
      );
    }
    nodes.push({ ...hover, type: "query" });
  }

  for (const [start, end, text] of notations.highlights) {
    nodes.push({ type: "highlight", start, length: end - start, text });
  }

  for (const target of notations.completions) {
    const file = getFileAtPosition(target);
    if (isInRemoval(target) || !file) {
      throw new TwoslashError(
        "Invalid completion query",
        `The request on line ${pc.indexToPos(target).line + 2} for completions via ^| is in a removal range.`,
        "This is likely that the positioning is off.",
      );
    }

    const prefix = /[$\w]+$/.exec(code.slice(0, target))?.[0] ?? "";
    const position = toFile(file, target, SpanMapFeature.Completion);
    if (position === undefined) {
      throw new TwoslashError(
        "Invalid completion query",
        `The request on line ${pc.indexToPos(target).line + 2} in ${file.filename} for completions via ^| is in code that TypeScript doesn't complete.`,
        "This is likely that the positioning is off.",
      );
    }
    const result = languageService.getCompletionsAtPosition(getPath(file), position);
    const completions: CompletionEntry[] = [];
    for (const entry of result?.entries ?? []) {
      if (!entry.name.startsWith(prefix)) continue;
      completions.push({ name: entry.name, kind: entry.kind && completionKinds[entry.kind] });
    }
    if (completions.length === 0 && !handbookOptions.noErrorValidation) {
      throw new TwoslashError(
        "Invalid completion query",
        `The request on line ${pc.indexToPos(target).line + 2} in ${file.filename} for completions via ^| returned no completions from the compiler. (prefix: ${prefix})`,
        "This is likely that the positioning is off.",
      );
    }
    nodes.push({
      type: "completion",
      start: target,
      length: 0,
      completions,
      completionsPrefix: prefix,
    });
  }

  let errorNodes: NodeWithoutPosition<NodeError>[] = [];
  const { noErrors, noErrorsCutted } = handbookOptions;
  if (noErrors !== true) {
    const ignores = Array.isArray(noErrors) ? noErrors : [];
    function addError(
      file: VirtualFile,
      start: number,
      end: number,
      code: number,
      text: string,
      level: NodeError["level"] = "error",
    ) {
      if (ignores.includes(code)) return;
      if (noErrorsCutted && isInRemoval(start)) return;
      errorNodes.push({
        type: "error",
        start,
        length: end - start,
        code,
        filename: file.filename,
        text,
        level,
      });
    }
    for (const file of block.files) {
      const filepath = getPath(file);
      // TypeScript gives the diagnostics of a Vue file in its positions, with the directives of Vue applied
      for (const diagnostic of [
        ...program.getSemanticDiagnostics(filepath),
        ...program.getSyntacticDiagnostics(filepath),
      ]) {
        addError(
          file,
          fromFile(file, diagnostic.pos),
          fromFile(file, diagnostic.end),
          diagnostic.code,
          flattenDiagnosticMessage(diagnostic, "\n"),
          (["warning", "error", "suggestion", "message"] as const)[diagnostic.category],
        );
      }
    }
  }
  nodes.push(...errorNodes);
  if (!handbookOptions.noErrorValidation) validateCodeForErrors(errorNodes, handbookOptions);
  if (handbookOptions.showEmit) {
    return getEmit(block, program, getPath, handbookOptions, customTags);
  }

  let outputCode = code;
  if (!handbookOptions.keepNotations) {
    ({ code: outputCode, nodes } = removeCodeRanges(code, removals, nodes));
  }
  const outputPc = outputCode === code ? pc : createPositionConverter(outputCode);
  return { code: outputCode, nodes: resolveNodePositions(nodes, outputPc) };
}

/**
 * The code that TypeScript emits for the block, `showEmittedFile`, or the JavaScript of the last file
 */
function getEmit(
  block: Block,
  program: Project["program"],
  getPath: (file: VirtualFile) => string,
  { showEmittedFile }: HandbookOptions,
  customTags: string[],
): TwoslashReturn {
  const paths = block.files.map(getPath);
  const output = showEmittedFile?.endsWith(".d.ts")
    ? program.getDeclarationEmit(paths)
    : program.getJavaScriptEmit(paths);
  const main = paths.at(-1);
  let emitted: [name: string, file: EmitOutputFile] | undefined;
  for (const [name, file] of output.outputFiles) {
    const matches = showEmittedFile
      ? name.endsWith(`/${showEmittedFile}`)
      : file.sourceFileName === main && /\.[cm]?jsx?$/.test(name);
    if (matches) emitted = [name, file];
  }
  if (!emitted) {
    const names = Array.from(output.outputFiles.keys(), (name) => path.posix.basename(name));
    throw new TwoslashError(
      "Invalid emitted file",
      `${showEmittedFile ?? "The JavaScript of the code block"} isn't emitted, the files emitted are: ${names.join(", ")}.`,
      "Check `// @showEmittedFile` in the code block.",
    );
  }
  const [name, file] = emitted;
  let extension = name.slice(name.lastIndexOf(".") + 1);
  if (name.endsWith(".d.ts")) extension = "ts";
  else if (extension === "map") extension = "json";
  // TypeScript emits the comments of the notations
  return { code: removeNotations(file.text, customTags), nodes: [], extension };
}
