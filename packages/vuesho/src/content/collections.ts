import { execFile } from "node:child_process";
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { getStaticParams, type Params } from "fumadocs-core/source";
import { createFilter, normalizePath } from "vite";
import { parse as parseYaml } from "yaml";
import { parseFrontmatter } from "../markdown/syntax";
import type { MarkdownOptions } from "../markdown/compile";
import { getErrorDetail, getErrorMessage, VueshoError, warn } from "../site/error";
import type { Evaluation, RunOptions } from "../vite/config";
import { isNotAPage, parseParamNames } from "../routes/paths";
import { toRootId } from "../vite/state";
import { extractFrontmatterModule, runCode, type ImportRef } from "./data-in-code";
import {
  DATA_AT,
  type CollectionFiles,
  type CollectionKind,
  type DocOptions,
  type DocsOptions,
} from "./define";
import { formatCollectionQuery, readModuleId } from "./module-id";
import {
  defaultMetaSchema,
  defaultPageSchema,
  formatIssues,
  validateFrontmatter,
  type CollectionSchema,
  type FrontmatterFields,
  type StandardSchemaV1,
} from "./schema";

export const DATA_QUERY = "vuesho-data";

/**
 * A name that is in no collection, whatever the patterns: one starting with `_` holds what pages include or import,
 * and those starting with `.` and `node_modules` are left out by `import.meta.glob`.
 */
const HIDDEN = ["_*", ".*", "node_modules"].flatMap((name) => [`!**/${name}`, `!**/${name}/**`]);

const DATA_IN_CODE = /\.[cm]?[jt]s$/;

const parseDataFile = (file: string, source: string): Record<string, unknown> =>
  file.endsWith(".yaml") ? parseYaml(source) : JSON.parse(source);

interface FileGroup {
  patterns: string[];
  hasFile: (relative: string) => boolean;
  schema: CollectionSchema<StandardSchemaV1>;
}

export interface EvaluatedCollection {
  key: string;
  signature: string;
  /** By its real path unless `resolve.preserveSymlinks`, as Vite names modules. */
  dir: string;
  pages?: FileGroup & {
    markdown?: MarkdownOptions;
    /** The folder of the collection's components of the pages. */
    components?: string;
    lastModified: boolean;
  };
  meta?: FileGroup;
}

type Group = "pages" | "meta";

type Options = DocsOptions<StandardSchemaV1, StandardSchemaV1, boolean> &
  DocOptions<StandardSchemaV1, boolean> & { type?: "doc" | "meta" };

export interface CollectionCall {
  /** Its name in the ids of its modules and of its JSON Schemas: its folder, like `content-blog`, then `~2`, `~3`. */
  key: string;
  signature: string;
  kind: CollectionKind;
  options?: Options;
}

/**
 * `import.meta.glob` matches with picomatch in development and with Rolldown in a build, and `createFilter` with
 * picomatch. They read parentheses differently, extglobs included, and `createFilter` reads a backslash as a separator,
 * so a pattern has none of them.
 */
function createFileGroup(written: string[] | undefined, fallback: string[], at: string) {
  const bad = written?.find((pattern) => /[()\\]/.test(pattern));
  if (bad !== undefined) {
    throw new VueshoError(
      `the pattern "${bad}" of ${at} has "(", ")" or "\\", which \`import.meta.glob\` reads differently in development and in a build: match such a character with "?", like "?group?/**", and write alternatives with braces, like "{a,b}/**".`,
    );
  }

  const patterns: string[] = [];
  const include: string[] = [];
  const exclude: string[] = [];
  const add = (pattern: string) => {
    const own = pattern.replace(/^(!?)\.\//, "$1");
    patterns.push(own);
    if (own.startsWith("!")) exclude.push(own.slice(1));
    else include.push(own);
  };

  for (const pattern of written ?? fallback) add(pattern);
  for (const pattern of HIDDEN) add(pattern);

  const filter = createFilter(include, exclude, { resolve: false });

  return { patterns, hasFile: (relative: string) => include.length > 0 && filter(relative) };
}

function evaluateCollection(
  {
    root,
    configName,
    preserveSymlinks,
    siteMarkdown = {},
  }: {
    root: string;
    configName: string;
    preserveSymlinks: boolean;
    siteMarkdown?: MarkdownOptions;
  },
  { key, signature, kind, options = {} }: CollectionCall,
): EvaluatedCollection {
  const dir = path.resolve(root, options.dir ?? "content");

  // A misspelled folder would give a collection without files.
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new VueshoError(
      `The collection "${key}" of ${configName} reads the folder "${options.dir ?? "content"}", which doesn't exist: \`dir\` of \`${kind}()\` is a folder from the root of the project, "content" by default.`,
    );
  }

  const real = preserveSymlinks ? dir : realpathSync(dir);
  const describeOption = (option: string) =>
    `\`${option}\` of the collection "${key}" in ${configName}`;

  if (options.type === "meta") {
    const files = createFileGroup(
      options.files,
      ["**/*.{json,yaml}", "**/meta{,.*}.{js,ts}"],
      describeOption("files"),
    );
    return {
      key,
      signature,
      dir: real,
      meta: { ...files, schema: options.schema ?? defaultMetaSchema },
    };
  }

  const docs = kind === "defineDocs" ? (options.docs ?? {}) : options;
  const prefix = kind === "defineDocs" ? "docs." : "";
  const meta = kind === "defineDocs" ? (options.meta ?? {}) : undefined;

  if (docs.markdown !== undefined && typeof docs.markdown !== "function") {
    throw new VueshoError(
      `${describeOption(`${prefix}markdown`)} is no function: give a function of the config's \`markdown\` options that returns the collection's, like \`(site) => ({ ...site, imageSize: false })\`.`,
    );
  }

  const components = docs.components && path.resolve(root, docs.components);
  if (components && !statSync(components, { throwIfNoEntry: false })?.isDirectory()) {
    throw new VueshoError(
      `${describeOption(`${prefix}components`)} is "${docs.components}", which is no folder: give the folder of the collection's components from the root of the project, like "src/components/blog".`,
    );
  }

  return {
    key,
    signature,
    dir: real,
    pages: {
      ...createFileGroup(docs.files, ["**/*.md"], describeOption(`${prefix}files`)),
      schema: docs.schema ?? defaultPageSchema,
      markdown: docs.markdown?.(siteMarkdown),
      components,
      lastModified: docs.lastModified ?? false,
    },
    meta: meta && {
      ...createFileGroup(
        meta.files,
        ["**/meta{,.*}.{json,yaml,js,ts}"],
        describeOption("meta.files"),
      ),
      schema: meta.schema ?? defaultMetaSchema,
    },
  };
}

function listFiles(dir: string, from = ""): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(path.join(dir, from), { withFileTypes: true })) {
    // The names of `HIDDEN`.
    if (isNotAPage(entry.name) || entry.name.startsWith(".") || entry.name === "node_modules")
      continue;

    const relative = from ? `${from}/${entry.name}` : entry.name;

    if (entry.isDirectory()) files.push(...listFiles(dir, relative));
    else if (entry.isFile()) files.push(relative);
  }

  return files;
}

export async function readLastCommitDates(
  dir: string,
): Promise<{ dates: Map<string, string>; failure?: string }> {
  const dates = new Map<string, string>();
  let output: string;

  try {
    const args = [
      "log",
      "--no-merges",
      "--format=%x00%aI",
      "--name-only",
      "-z",
      "--relative",
      "--",
      ".",
    ];
    const result = await promisify(execFile)("git", args, {
      cwd: dir,
      maxBuffer: 256 * 1024 * 1024,
    });
    output = result.stdout;
  } catch (error) {
    const stderr = (error as { stderr?: unknown }).stderr;
    const failure = (typeof stderr === "string" && stderr.trim()) || getErrorMessage(error);
    return { dates, failure };
  }

  // Newest first, each commit is an empty field, its date, then the paths it changed.
  let date: string | undefined;
  let expectDate = false;

  for (const field of output.split("\0")) {
    if (field === "") {
      expectDate = true;
    } else if (expectDate) {
      date = new Date(field).toISOString();
      expectDate = false;
    } else if (date) {
      const file = path.join(dir, field.replace(/^\n/, ""));
      if (!dates.has(file)) dates.set(file, date);
    }
  }

  return { dates };
}

const pickStaticParams = (data: unknown) =>
  typeof data === "object" && data !== null && "staticParams" in data
    ? (data.staticParams as Params[] | undefined)
    : undefined;

interface KeptReads {
  collections: EvaluatedCollection[];
  listed?: Promise<Map<EvaluatedCollection, { pages: string[]; drafts: string[] }>>;
  read: Map<string, Read>;
}

interface Read {
  group: Group;
  input: Record<string, unknown>;
  data: Record<string, unknown>;
  imports?: Map<unknown, ImportRef>;
  dependencies: string[];
}

export function readCollections(
  options: RunOptions & { isDev: boolean; name: string },
  evaluation: () => Promise<Evaluation>,
  fields: () => Promise<FrontmatterFields>,
) {
  const { root, isDev, resolve, name: configName } = options;
  const kept = new WeakMap<Evaluation, KeptReads>();

  const getKeptReads = (evaluated: Evaluation) => {
    const known = kept.get(evaluated);
    if (known) return known;

    const collections = evaluated.calls.map((call) =>
      evaluateCollection(
        {
          root,
          configName,
          preserveSymlinks: resolve?.preserveSymlinks === true,
          siteMarkdown: evaluated.siteMarkdown,
        },
        call,
      ),
    );

    const own: KeptReads = { collections, read: new Map() };
    kept.set(evaluated, own);
    return own;
  };

  const relativize = (file: string) => normalizePath(path.relative(root, file));
  /** The collections that warned that git fails, since each load of their files reads the dates again. */
  const undated = new Set<string>();

  async function findCollection(key: string | undefined) {
    if (key === undefined) return;
    return getKeptReads(await evaluation()).collections.find((each) => each.key === key);
  }

  function findGroup(collection: EvaluatedCollection, file: string): Group | undefined {
    const relative = normalizePath(path.relative(collection.dir, file));
    if (relative.startsWith("../") || path.isAbsolute(relative)) return;

    const isPage = collection.pages?.hasFile(relative);
    const isMeta = collection.meta?.hasFile(relative);

    if (isPage && isMeta) {
      throw new VueshoError(
        `${relativize(file)} is in the pages and in the \`meta.json\` files of the collection "${collection.key}" of ${configName}, and a file of a collection is one or the other: leave it out of one with a pattern of \`files\` that starts with \`!\`, like "!${relative}".`,
      );
    }

    if (isPage) return "pages";
    if (isMeta) return "meta";
    return undefined;
  }

  function runDataCode(id: string, code: { text: string; lang: string }) {
    return runCode(options, id, code).catch((error: unknown) => {
      throw new VueshoError(
        `${relativize(id)} fails when the build runs it: ${getErrorDetail(error)}`,
        {
          cause: error,
        },
      );
    });
  }

  async function readInput(file: string, group: Group, source: string) {
    const dependencies: string[] = [];
    let input: Record<string, unknown>;
    let at: ((params: Params) => Record<string, unknown>) | undefined;
    let imports: Map<unknown, ImportRef> | undefined;

    if (group === "meta" && DATA_IN_CODE.test(file)) {
      const ran = await runDataCode(file, { text: source, lang: path.extname(file).slice(1) });
      dependencies.push(...ran.dependencies);
      imports = ran.imports;

      const data = ran.exports.default;
      const staticParams = ran.exports.staticParams ?? pickStaticParams(data);
      const withParams = staticParams === undefined ? {} : { staticParams };

      if (typeof data === "function") {
        input = withParams;
        at = (params) => data(params);
      } else {
        input = { ...(data as object), ...withParams };
      }
    } else if (group === "meta") {
      input = parseDataFile(file, source);
    } else {
      input = parseFrontmatter(source).data;
      const code = extractFrontmatterModule(source, file);

      if (code) {
        const ran = await runDataCode(file, code);
        dependencies.push(...ran.dependencies);
        imports = ran.imports;

        const value = ran.exports.frontmatter;
        const yaml = input;

        if (typeof value === "function") at = (params) => ({ ...yaml, ...value(params) });
        else input = { ...yaml, ...(value as object) };
      }
    }

    return { input, at, imports, dependencies };
  }

  function toData(
    file: string,
    result: { value?: unknown; issues?: readonly StandardSchemaV1.Issue[]; of?: string },
    params?: Params,
  ) {
    if (!result.issues) return result.value as Record<string, unknown>;
    throw new VueshoError(
      `${relativize(file)} doesn't match ${result.of ?? "the schema of its collection"}${params ? ` for ${JSON.stringify(params)}` : ""}:${formatIssues(result.issues)}`,
    );
  }

  async function validate(
    schema: StandardSchemaV1,
    input: unknown,
    file: string,
    params?: Params,
    own?: FrontmatterFields,
  ) {
    const of = "the schema of its collection";
    return toData(
      file,
      await validateFrontmatter(own ?? new Map(), input as never, schema, of),
      params,
    );
  }

  /**
   * The input of a JSON or YAML file of a group, and its validation by the schema of the group, a promise when the schema
   * validates asynchronously, which the build's run of the config can't wait for.
   */
  function readDataFile(file: string, group: FileGroup, source: string) {
    let input: Record<string, unknown>;
    try {
      input = parseDataFile(file, source);
    } catch (error) {
      throw new VueshoError(`${relativize(file)} can't be parsed: ${getErrorMessage(error)}`, {
        cause: error,
      });
    }

    const { schema } = group;
    const resolved = typeof schema === "function" ? schema({ path: file, source }) : schema;
    return { input, validated: resolved["~standard"].validate(input) };
  }

  /**
   * The reads that the files of one load share, so a meta file that the data in code of many files reads is read once:
   * the names in each folder, and each meta file as input.
   */
  function createLoadReads() {
    const folders = new Map<string, Promise<string[]>>();
    const metas = new Map<string, ReturnType<typeof readInput>>();

    return {
      listFolder(dir: string) {
        let names = folders.get(dir);
        if (!names) {
          names = readdir(dir);
          folders.set(dir, names);
        }

        return names;
      },
      readMeta(file: string) {
        let read = metas.get(file);
        if (!read) {
          read = readFile(file, "utf8").then((source) => readInput(file, "meta", source));
          metas.set(file, read);
        }

        return read;
      },
    };
  }

  async function readData(
    file: string,
    collection: EvaluatedCollection | undefined,
    load = createLoadReads(),
  ): Promise<Read> {
    const group = collection && findGroup(collection, file);
    if (!collection || !group) throw new VueshoError(`${relativize(file)} is in no collection.`);

    const source = await readFile(file, "utf8");
    if (group === "meta" && !DATA_IN_CODE.test(file)) {
      const { input, validated } = readDataFile(file, collection.meta!, source);
      return { group, input, data: toData(file, await validated), dependencies: [] };
    }

    const { input, at, imports, dependencies } = await readInput(file, group, source).catch(
      (error: unknown) => {
        // An error of the build, like frontmatter in code that fails, names its file already.
        if (error instanceof VueshoError) throw error;
        throw new VueshoError(`${relativize(file)} can't be parsed: ${getErrorMessage(error)}`, {
          cause: error,
        });
      },
    );

    const own = group === "pages" ? await fields() : undefined;
    const { schema } = collection[group]!;
    const resolved = typeof schema === "function" ? schema({ path: file, source }) : schema;
    const createRead = (data: unknown): Read => ({
      group,
      input,
      data: data as Record<string, unknown>,
      imports,
      dependencies,
    });

    if (!at) return createRead(await validate(resolved, input, file, undefined, own));

    const relative = normalizePath(path.relative(collection.dir, file));

    // The lists of params of the meta files of the folders of the file, keyed by their paths without the extension.
    const lists = new Map<string, Params[] | undefined>();

    if (collection.meta) {
      // The folders of the file, from the folder of the collection down.
      const folders = [""];
      for (let at = relative.indexOf("/"); at !== -1; at = relative.indexOf("/", at + 1)) {
        folders.push(relative.slice(0, at));
      }

      await Promise.all(
        folders.map(async (folder) => {
          for (const name of await load.listFolder(path.join(collection.dir, folder))) {
            const at = folder ? `${folder}/${name}` : name;
            const meta = normalizePath(path.join(collection.dir, at));
            if (
              !/^meta(\.[^.]+)?\.\w+$/.test(name) ||
              !collection.meta!.hasFile(at) ||
              meta === file
            )
              continue;

            const read = await load.readMeta(meta);
            dependencies.push(meta, ...read.dependencies);
            lists.set(at.slice(0, -path.extname(at).length), pickStaticParams(read.input));
          }
        }),
      );
    }

    if (group === "meta")
      lists.set(relative.slice(0, -path.extname(relative).length), pickStaticParams(input));

    let list: Params[] | undefined;
    try {
      list = getStaticParams(relative, {
        staticParams: group === "pages" ? pickStaticParams(input) : undefined,
        readStaticParams: (key) => lists.get(key),
      });
    } catch (error) {
      throw new VueshoError(
        `${relativize(file)}: ${getErrorMessage(error)}. List the values of its params with \`staticParams\` in its frontmatter, or in a meta file of a folder of its path.`,
        { cause: error },
      );
    }
    if (!list) return createRead(await validate(resolved, at({}), file, undefined, own));

    const table: Record<string, unknown> = {};
    for (const params of list) {
      table[JSON.stringify(params)] = await validate(resolved, at(params), file, params, own);
    }

    return createRead({ ...input, [DATA_AT]: table });
  }

  function loadListedFiles(evaluated: Evaluation) {
    const keptReads = getKeptReads(evaluated);
    keptReads.listed ??= (async () => {
      const listed = new Map<EvaluatedCollection, { pages: string[]; drafts: string[] }>();
      const failures = new Map<string, unknown>();
      // Collections can share a folder, which is read once.
      const under = new Map<string, string[]>();
      const reads: Promise<void>[] = [];
      const load = createLoadReads();

      for (const collection of keptReads.collections) {
        const own = { pages: [] as string[], drafts: [] as string[] };
        listed.set(collection, own);
        if (!under.has(collection.dir)) under.set(collection.dir, listFiles(collection.dir));

        const matched = under
          .get(collection.dir)!
          .filter((name) => collection.pages?.hasFile(name) || collection.meta?.hasFile(name));
        reads.push(
          ...matched.map(async (name) => {
            const file = normalizePath(path.join(collection.dir, name));
            try {
              const data = await readData(file, collection, load);
              keptReads.read.set(`${file}?${formatCollectionQuery(collection.key)}`, data);
              if (data.group === "meta") return;

              // `draft` of the data, or of the frontmatter when the schema leaves it out.
              const hasDraft =
                typeof data.data === "object" && data.data !== null && "draft" in data.data;
              const { draft } = hasDraft ? data.data : data.input;
              const files = draft === true ? own.drafts : own.pages;
              files.push(file);
            } catch (error) {
              failures.set(getErrorDetail(error), error);
            }
          }),
        );
      }

      await Promise.all(reads);

      if (failures.size > 0) {
        const all = [...failures.keys()].sort();
        throw new VueshoError(all.join("\n"), {
          cause: new AggregateError(all.map((each) => failures.get(each))),
        });
      }

      for (const { pages, drafts } of listed.values()) {
        pages.sort();
        drafts.sort();
      }

      return listed;
    })();

    return keptReads.listed;
  }

  return {
    /**
     * The build reads the pages of a collection after the config runs, since they validate with the frontmatter fields
     * of the plugins that the run creates.
     */
    createCollector() {
      const calls: CollectionCall[] = [];
      const inputs: string[] = [];
      const perFolder = new Map<string, number>();

      function collect(signature: string, kind: CollectionKind, own?: Options) {
        // The server finds the files of a collection by its signature.
        const first = calls.find((call) => call.signature === signature);
        if (first) {
          throw new VueshoError(
            `\`${kind}()\` creates a second collection of the folder "${own?.dir ?? "content"}" with the type and the patterns of the collection "${first.key}", which the server can't tell apart: give one of them other \`files\` patterns or another folder, or use one collection.`,
          );
        }

        // The folder from the root, with `-` for what has a meaning in an id or a query, like `/`, which Rolldown reads
        // as a folder of the module that imports a sub-module of a page.
        const folder =
          relativize(path.resolve(root, own?.dir ?? "content"))
            .replace(/[^\w-]+/g, "-")
            .replace(/^-+|-+$/g, "") || "root";
        const count = (perFolder.get(folder) ?? 0) + 1;
        perFolder.set(folder, count);

        const call: CollectionCall = {
          key: count === 1 ? folder : `${folder}~${count}`,
          signature,
          kind,
          options: own,
        };
        calls.push(call);

        if (own?.type !== "meta")
          return `the collection "${call.key}" holds pages, which the build reads only after the config runs, since their frontmatter fields come from the plugins: read its pages in a hook of a plugin, like \`this.getPages()\``;

        return (): CollectionFiles => {
          const collection = evaluateCollection(
            { root, configName, preserveSymlinks: resolve?.preserveSymlinks === true },
            call,
          );
          const meta: Record<string, unknown> = {};

          for (const name of listFiles(collection.dir).filter(collection.meta!.hasFile).sort()) {
            const file = normalizePath(path.join(collection.dir, name));
            if (DATA_IN_CODE.test(file)) {
              throw new VueshoError(
                `${relativize(file)} is a data file in code, which the build can't run while ${configName} runs: write its data as YAML or JSON, or read the collection "${call.key}" in a hook of a plugin.`,
              );
            }

            const { validated } = readDataFile(file, collection.meta!, readFileSync(file, "utf8"));
            if (validated instanceof Promise) {
              // The run fails here, without the outcome of the validation.
              validated.catch(() => {});
              throw new VueshoError(
                `the schema of the collection "${call.key}" validates ${relativize(file)} asynchronously, which the build can't while ${configName} runs: read the collection in a hook of a plugin, or give it a schema that validates synchronously.`,
              );
            }

            meta[`./${name}`] = toData(file, validated);
            inputs.push(file);
          }

          return {
            dir: toRootId(root, collection.dir),
            absoluteDir: normalizePath(collection.dir),
            query: formatCollectionQuery(call.key),
            meta,
          };
        };
      }

      return { calls, inputs, collect };
    },

    async getCollections(): Promise<readonly EvaluatedCollection[]> {
      return getKeptReads(await evaluation()).collections;
    },

    async listPages(): Promise<string[]> {
      const listed = await loadListedFiles(await evaluation());
      return [...listed].flatMap(([collection, files]) =>
        files.pages.map((file) => `${file}?${formatCollectionQuery(collection.key)}`),
      );
    },

    async getParamNames(id: string): Promise<string[]> {
      const { file, collection: key } = readModuleId(id);
      const collection = await findCollection(key);
      if (!collection || findGroup(collection, file) !== "pages") return [];
      return parseParamNames(path.relative(collection.dir, file));
    },

    async getPageOptions(id: string): Promise<{ markdown?: MarkdownOptions; components?: string }> {
      const { file, collection: key } = readModuleId(id);
      const collection = await findCollection(key);
      if (!collection || findGroup(collection, file) !== "pages") return {};

      return collection.pages ?? {};
    },

    async loadDataModule(id: string): Promise<{ code: string; dependencies: string[] }> {
      const { file, collection: key } = readModuleId(id);
      const collection = await findCollection(key);
      const listed =
        collection &&
        getKeptReads(await evaluation()).read.get(
          `${file}?${formatCollectionQuery(collection.key)}`,
        );
      const read = listed ? { ...listed, dependencies: [] } : await readData(file, collection);

      // The data of the file as code, which keeps a `Date` of a schema's output and the imports of data in code.
      try {
        const { imports } = read;
        const lines: string[] = [];
        const names = new Map<unknown, string>();
        const findImport = (item: unknown) => {
          const ref = imports?.get(item);
          if (!ref) return;

          const known = names.get(item);
          if (known) return known;

          const name = `_i${names.size}`;
          names.set(item, name);

          const imported = /^[A-Za-z_$][\w$]*$/.test(ref.imported)
            ? ref.imported
            : JSON.stringify(ref.imported);
          const binding = ref.imported === "default" ? name : `{ ${imported} as ${name} }`;
          lines.push(`import ${binding} from ${JSON.stringify(ref.source)};\n`);

          return name;
        };

        const toCode = (item: unknown, at: string): string => {
          if (item === undefined) return "undefined";
          if (item === null || ["string", "boolean", "number"].includes(typeof item))
            return JSON.stringify(item);
          if (item instanceof Date) return `new Date(${item.getTime()})`;

          const imported = findImport(item);
          if (imported) return imported;

          if (Array.isArray(item))
            return `[${item.map((each, i) => toCode(each, at ? `${at}.${i}` : String(i))).join(", ")}]`;

          const prototype = typeof item === "object" && Object.getPrototypeOf(item);
          // An object with a function of its own, like a component, is a value of code rather than data.
          const ofCode =
            imports &&
            Object.values(item as object).some(
              (each) => typeof each === "function" && !findImport(each),
            );

          if ((prototype === Object.prototype || prototype === null) && !ofCode) {
            const entries = Object.entries(item as object).map(
              ([name, each]) =>
                `${JSON.stringify(name)}: ${toCode(each, at ? `${at}.${name}` : name)}`,
            );
            return `{ ${entries.join(", ")} }`;
          }

          throw new Error(
            imports
              ? `\`${at}\` is a value of code that is not JSON, a \`Date\` or an import of the file: import it in the file, or give data.`
              : `the output of its schema has a value that is not JSON or a \`Date\` at \`${at}\`, which a page can't hold.`,
          );
        };

        const { [DATA_AT]: table, ...data } = read.data;
        const entries = Object.entries(data).map(
          ([key, item]) => `${JSON.stringify(key)}: ${toCode(item, key)}`,
        );

        if (table) {
          const at = Object.entries(table as object).map(([params, item]) => {
            try {
              return `${JSON.stringify(params)}: ${toCode(item, "")}`;
            } catch (error) {
              throw new Error(`for ${params}, ${getErrorMessage(error)}`);
            }
          });
          entries.push(`${JSON.stringify(DATA_AT)}: { ${at.join(", ")} }`);
        }

        return {
          code: `${lines.join("")}export default { ${entries.join(", ")} };\n`,
          dependencies: read.dependencies,
        };
      } catch (error) {
        throw new VueshoError(getErrorMessage(error), { file: relativize(file), cause: error });
      }
    },

    async generateFilesCode(key: string): Promise<string> {
      const evaluated = await evaluation();
      const collection = getKeptReads(evaluated).collections.find((each) => each.key === key)!;
      const { dir, pages, meta } = collection;
      // A key of the glob is `./` and the path from the folder. A file left out, like a draft, is escaped as a pattern.
      const formatGlob = (group: FileGroup, query: object, leaveOut: string[] = []) => {
        const patterns = [...group.patterns];

        for (const file of leaveOut) {
          const relative = normalizePath(path.relative(dir, file));
          patterns.push(`!${relative.replace(/[[\]{}()*?!+@]/g, "\\$&")}`);
        }

        const fromFolder = patterns.map((each) => each.replace(/^(!?)/, "$1./"));
        const options = { base: `/${relativize(dir)}`, ...query };

        return `import.meta.glob(${JSON.stringify(fromFolder)}, ${JSON.stringify(options)})`;
      };

      // The query names the collection of a module, so a file in two collections is a module of each.
      const query = `?${formatCollectionQuery(key)}`;
      const data = { query: `${query}&${DATA_QUERY}`, import: "default", eager: true };
      const files = [
        `dir: ${JSON.stringify(toRootId(root, dir))}`,
        `absoluteDir: ${JSON.stringify(normalizePath(dir))}`,
      ];

      if (pages) {
        const drafts = isDev ? [] : (await loadListedFiles(evaluated)).get(collection)!.drafts;
        const fields = [
          `data: ${formatGlob(pages, data, drafts)}`,
          `load: ${formatGlob(pages, { query }, drafts)}`,
        ];

        if (pages.lastModified) {
          // A deployed server has no repository, so the dates are written with the files.
          const { dates, failure } = await readLastCommitDates(dir);
          if (failure !== undefined && !undated.has(key)) {
            undated.add(key);
            warn(
              `\`lastModified\` of the collection "${key}" reads no dates, since git fails in ${relativize(dir)}: ${failure}`,
            );
          }

          const byKey: Record<string, string> = {};

          for (const [file, date] of dates) {
            if (file.endsWith(".md")) byKey[`./${normalizePath(path.relative(dir, file))}`] = date;
          }

          fields.push(`lastModified: ${JSON.stringify(byKey)}`);
        }

        files.push(`pages: { ${fields.join(", ")} }`);
      }

      if (meta) files.push(`meta: ${formatGlob(meta, data)}`);
      files.push(`query: ${JSON.stringify(query.slice(1))}`);

      return `{ ${files.join(", ")} }`;
    },
  };
}
