import { execFile } from "node:child_process";
import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { getFolderParams, getStaticParams, isDynamicPath, type Params } from "fumadocs-core/source";
import { createFilter, normalizePath } from "vite";
import { parse as parseYaml } from "yaml";
import { parseFrontmatter } from "../markdown/syntax";
import type { MarkdownOptions } from "../markdown/compile";
import { getErrorDetail, getErrorMessage, VueshoError, warn } from "../site/error";
import { runModule, type Evaluation, type RunOptions } from "../vite/config";
import { isNotAPage, parseParamNames } from "../routes/paths";
import { toRootId } from "../vite/state";
import {
  extractFrontmatterModule,
  frontmatterModulePlugin,
  isData,
  isPlainObject,
  recordCodeValues,
  toFrontmatterModuleId,
  type CodeValue,
} from "./data-in-code";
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
    if (isNotAPage(entry.name) || entry.name.startsWith(".") || entry.name === "node_modules") {
      continue;
    }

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

/** The values that the code of a file made, by where they are in the module of the code, which the site runs again. */
interface CodeValues {
  module: string;
  values: Map<unknown, CodeValue>;
}

interface Read {
  group: Group;
  input: Record<string, unknown>;
  data: Record<string, unknown>;
  code?: CodeValues;
  dependencies: string[];
  /** The folders where a file added or removed changes the data, like a page that lists params. */
  folders?: string[];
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

  /** Runs the module of the code of `file`, with the files it imports. */
  async function runDataCode(file: string, id: string) {
    const ran = await runModule(options, id, frontmatterModulePlugin()).catch((error: unknown) => {
      throw new VueshoError(
        `${relativize(file)} fails when the build runs it: ${getErrorDetail(error)}`,
        { cause: error },
      );
    });

    return { exports: ran.module, dependencies: ran.dependencies.filter((each) => each !== id) };
  }

  /** `dynamic` tells whether the path of the file in its collection has params, like `[framework]/meta.ts`. */
  async function readInput(file: string, group: Group, source: string, dynamic: boolean) {
    const dependencies: string[] = [];
    let input: Record<string, unknown>;
    let at: ((params: Params) => Record<string, unknown>) | undefined;
    let code: CodeValues | undefined;

    /** Records the values of `value`, which the export expression `root` made. */
    const record = (value: unknown, root: string) => {
      recordCodeValues(code!.values, value, root);
      return value as Record<string, unknown>;
    };

    if (group === "meta" && DATA_IN_CODE.test(file)) {
      const ran = await runDataCode(file, file);
      dependencies.push(...ran.dependencies);
      code = { module: file, values: new Map() };

      const data = ran.exports.default;
      const staticParams = ran.exports.staticParams ?? pickStaticParams(data);
      const withParams = staticParams === undefined ? {} : { staticParams };

      // Outside a dynamic folder, a function runs at no params, and the files under it read their lists from its data.
      if (typeof data === "function" && dynamic) {
        input = withParams;
        at = (params) => record(data(params), `default(${JSON.stringify(params)})`);
      } else if (typeof data === "function") {
        input = { ...record(data({}), "default({})"), ...withParams };
      } else {
        input = { ...record(data, "default"), ...withParams };
      }
    } else if (group === "meta") {
      input = parseDataFile(file, source);
    } else {
      input = parseFrontmatter(source).data;
      // Most pages have no frontmatter in code, and skip the run.
      if (extractFrontmatterModule(source, file)) {
        const id = toFrontmatterModuleId(file);
        const ran = await runDataCode(file, id);
        dependencies.push(...ran.dependencies);
        code = { module: id, values: new Map() };

        const value = ran.exports.frontmatter;
        const yaml = input;

        if (typeof value === "function") {
          at = (params) => ({
            ...yaml,
            ...record(value(params), `frontmatter(${JSON.stringify(params)})`),
          });
        } else {
          input = { ...yaml, ...record(value, "frontmatter") };
        }
      }
    }

    return { input, at, code, dependencies };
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
    const inputs = new Map<string, ReturnType<typeof readInput>>();
    const collections = new Map<string, string[]>();

    return {
      listFolder(dir: string) {
        let names = folders.get(dir);
        if (!names) {
          names = readdir(dir);
          folders.set(dir, names);
        }

        return names;
      },
      /** The files under the folder of a collection, by their paths from it. */
      listCollection(dir: string) {
        let names = collections.get(dir);
        if (!names) {
          names = listFiles(dir);
          collections.set(dir, names);
        }

        return names;
      },
      /** The input of a page or a meta file, at `relative` in its collection. */
      readInput(file: string, group: Group, relative: string) {
        let read = inputs.get(file);
        if (!read) {
          read = readFile(file, "utf8").then((source) =>
            readInput(file, group, source, isDynamicPath(relative)),
          );
          inputs.set(file, read);
        }

        return read;
      },
    };
  }

  type LoadReads = ReturnType<typeof createLoadReads>;

  /**
   * The lists of params of the meta files of the folders of a file, keyed by their paths without the extension, as
   * `getStaticParams()` reads them: its own list, for a meta file, is its input's.
   */
  async function readFolderLists(
    collection: EvaluatedCollection,
    relative: string,
    load: LoadReads,
    dependencies: string[],
    folders: string[],
  ) {
    const lists = new Map<string, Params[] | undefined>();
    if (!collection.meta) return lists;

    // The folders of the file, from the folder of the collection down.
    const scanned = [""];
    for (let at = relative.indexOf("/"); at !== -1; at = relative.indexOf("/", at + 1)) {
      scanned.push(relative.slice(0, at));
    }

    await Promise.all(
      scanned.map(async (folder) => {
        const dir = normalizePath(path.join(collection.dir, folder));
        folders.push(dir);

        for (const name of await load.listFolder(dir)) {
          const at = folder ? `${folder}/${name}` : name;
          if (!/^meta(\.[^.]+)?\.\w+$/.test(name) || !collection.meta!.hasFile(at)) continue;

          const meta = `${dir}/${name}`;
          const read = await load.readInput(meta, "meta", at);
          dependencies.push(meta, ...read.dependencies);
          lists.set(at.slice(0, -path.extname(at).length), pickStaticParams(read.input));
        }
      }),
    );

    return lists;
  }

  /** The params of the pages of a page file, as the loader makes them, `undefined` for one page at its own path. */
  function readPageParams(
    file: string,
    relative: string,
    input: Record<string, unknown>,
    lists: Map<string, Params[] | undefined>,
  ): Params[] | undefined {
    try {
      return getStaticParams(relative, {
        staticParams: pickStaticParams(input),
        readStaticParams: (key) => lists.get(key),
      });
    } catch (error) {
      throw new VueshoError(
        `${relativize(file)}: ${getErrorMessage(error)}. List the values of its params with \`staticParams\` in its frontmatter, or in a meta file of a folder of its path.`,
        { cause: error },
      );
    }
  }

  /**
   * The params at which the loader makes the folder of a meta file of a dynamic folder: those that the pages under it
   * fill (`getFolderParams()` of Fumadocs), so a page can add a value that the folder's own list doesn't have.
   */
  async function readFolderParams(
    collection: EvaluatedCollection,
    relative: string,
    load: LoadReads,
    dependencies: string[],
    folders: string[],
  ): Promise<Params[] | undefined> {
    const folder = path.posix.dirname(relative);
    folders.push(normalizePath(path.join(collection.dir, folder)));

    const pages = await Promise.all(
      load
        .listCollection(collection.dir)
        .filter((name) => name.startsWith(`${folder}/`) && collection.pages?.hasFile(name))
        // In the order of their paths, so the data of the folders is the same on every run.
        .sort()
        .map(async (name): Promise<[string, Params[] | undefined] | undefined> => {
          const page = normalizePath(path.join(collection.dir, name));
          const read = await load.readInput(page, "pages", name);
          dependencies.push(page, ...read.dependencies);
          const lists = await readFolderLists(collection, name, load, dependencies, folders);

          try {
            return [name, readPageParams(page, name, read.input, lists)];
          } catch {
            // The page fails where it is read itself, with its own error.
            return;
          }
        }),
    );

    return getFolderParams(pages.filter((each) => each !== undefined)).get(folder);
  }

  async function readData(
    file: string,
    collection: EvaluatedCollection | undefined,
    load = createLoadReads(),
  ): Promise<Read> {
    if (/[?#%]/.test(file)) {
      // Vite leaves such a file unresolved, at its path from the root.
      const shown = relativize(file.startsWith(root) ? file : path.join(root, file));
      throw new VueshoError(
        `${shown} has "?", "#" or "%" in its path, which Vite reads as a query, a hash or an escape, so it can't load the file: rename it. A page keeps such a character in its URL with the \`slugs\` option of \`createSite()\`.`,
      );
    }

    const group = collection && findGroup(collection, file);
    if (!collection || !group) throw new VueshoError(`${relativize(file)} is in no collection.`);

    const source = await readFile(file, "utf8");
    if (group === "meta" && !DATA_IN_CODE.test(file)) {
      const { input, validated } = readDataFile(file, collection.meta!, source);
      return { group, input, data: toData(file, await validated), dependencies: [] };
    }

    const relative = normalizePath(path.relative(collection.dir, file));
    // Through the reads of the load, which the lists of params of other files share.
    const read = await load.readInput(file, group, relative).catch((error: unknown) => {
      // An error of the build, like frontmatter in code that fails, names its file already.
      if (error instanceof VueshoError) throw error;
      throw new VueshoError(`${relativize(file)} can't be parsed: ${getErrorMessage(error)}`, {
        cause: error,
      });
    });
    const { input, at, code } = read;
    const dependencies = [...read.dependencies];

    const own = group === "pages" ? await fields() : undefined;
    const { schema } = collection[group]!;
    const resolved = typeof schema === "function" ? schema({ path: file, source }) : schema;
    // The folders whose files the lists of params come from, where a file added or removed changes them.
    const folders: string[] = [];
    const createRead = (data: unknown): Read => ({
      group,
      input,
      data: data as Record<string, unknown>,
      code,
      dependencies: [...new Set(dependencies)],
      folders: [...new Set(folders)],
    });

    if (!at) return createRead(await validate(resolved, input, file, undefined, own));

    let list: Params[] | undefined;

    if (group === "pages") {
      const lists = await readFolderLists(collection, relative, load, dependencies, folders);
      list = readPageParams(file, relative, input, lists);
    } else {
      list = await readFolderParams(collection, relative, load, dependencies, folders);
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

        if (own?.type !== "meta") {
          return `the collection "${call.key}" holds pages, which the build reads only after the config runs, since their frontmatter fields come from the plugins: read its pages in a hook of a plugin, like \`this.getPages()\``;
        }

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

    async loadDataModule(
      id: string,
    ): Promise<{ code: string; dependencies: string[]; folders: string[] }> {
      const { file, collection: key } = readModuleId(id);
      const collection = await findCollection(key);
      const listed =
        collection &&
        getKeptReads(await evaluation()).read.get(
          `${file}?${formatCollectionQuery(collection.key)}`,
        );
      const read = listed
        ? { ...listed, dependencies: [], folders: [] }
        : await readData(file, collection);

      // The data of the file as code, which keeps a `Date` of a schema's output, and refers to a value of the file's code
      // that isn't data, like a component, from the module of the code.
      try {
        const { code } = read;
        // The names of the export expressions that the data refers to, like `_r0` of `default({})`.
        const roots = new Map<string, string>();
        const referTo = ({ root, path }: CodeValue) => {
          let name = roots.get(root);
          if (!name) {
            name = `_r${roots.size}`;
            roots.set(root, name);
          }

          return name + path;
        };

        /** `inData` tells that the value is in data that the code made, which is written as it is. */
        const toCode = (item: unknown, at: string, inData = false): string => {
          if (item === undefined) return "undefined";
          if (item === null || ["string", "boolean", "number"].includes(typeof item)) {
            return JSON.stringify(item);
          }
          if (item instanceof Date) return `new Date(${item.getTime()})`;

          const isArray = Array.isArray(item);
          const isPlain = isArray || isPlainObject(item);
          const made = inData ? undefined : code?.values.get(item);
          if (made) {
            if (!isPlain || !isData(item)) return referTo(made);
            inData = true;
          }

          if (isArray) {
            const items = item.map((each, i) =>
              toCode(each, at ? `${at}.${i}` : String(i), inData),
            );
            return `[${items.join(", ")}]`;
          }

          if (isPlain) {
            const entries = Object.entries(item as object).map(
              ([name, each]) =>
                `${JSON.stringify(name)}: ${toCode(each, at ? `${at}.${name}` : name, inData)}`,
            );
            return `{ ${entries.join(", ")} }`;
          }

          throw new Error(
            `\`${at}\` is a value that the schema of its collection made, and isn't JSON or a \`Date\`: the site receives the output of a schema as data, so make the value in the file's code instead, like the \`frontmatter\` export of a page.`,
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

        const lines: string[] = [];
        if (roots.size > 0) lines.push(`import * as _c from ${JSON.stringify(code!.module)};\n`);
        for (const [root, name] of roots) lines.push(`const ${name} = _c.${root};\n`);

        return {
          code: `${lines.join("")}export default { ${entries.join(", ")} };\n`,
          dependencies: read.dependencies,
          folders: read.folders ?? [],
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
