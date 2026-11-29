import path from "node:path";
import { probe } from "@fumari/image-size";
import type { Root } from "hast";
import { fromParse5 } from "hast-util-from-parse5";
import markdownIt from "markdown-it";
import { parseFragment } from "parse5";
import {
  createLocalContent,
  parseMeta,
  serveFolders,
  type LocalContent,
  type LocalSourceOptions,
} from "@vuesho/local-content";
import {
  type AppShape,
  type Context,
  createCache,
  getSiteContext,
  type Plugin,
  type Source,
  type SourceConfig,
  type SourceFile,
  type StructuredData,
  type TOCEntry,
  VueshoError,
} from "vuesho/config";
import { defaultMetaSchema, type StandardSchemaV1 } from "vuesho/content";
import { highlightCode } from "vuesho/highlight";
import {
  pageMarkdownSyntax,
  parseFrontmatter,
  extractStructuredData,
  buildToc,
  type MarkdownOptions,
} from "vuesho/markdown";
import { obsidianSyntax, type Vault, type VaultFile } from "./syntax";

type PageData = SourceConfig["pageData"];
type MetaData = SourceConfig["metaData"];

/** A note rendered for a page: the tree of its body, its table of contents and its search data. */
interface RenderedNote {
  tree: Root;
  toc: TOCEntry[];
  structuredData: StructuredData;
}

/**
 * What renders a note, under a symbol key of its data, which the browser doesn't receive. A read that changes any file
 * of the vault gives every note a new one.
 */
interface Note {
  render: (ctx: Context, page: AppShape["page"]) => Promise<RenderedNote>;
}

const noteKey: unique symbol = Symbol("vuesho:obsidian");

const getNote = (page: { data: object }) => (page.data as { [noteKey]?: Note })[noteKey];

/** The key of a source of `createObsidian()` that holds the folder of its vault. */
const vaultKey: unique symbol = Symbol("vuesho:obsidian-vault");

/** The frontmatter of a note, read as leniently as Obsidian reads it. */
export interface ObsidianPageData {
  title: string;
  description?: string;
  icon?: string;
  full?: boolean;
  /** Other names of the note, which a wikilink finds it by. */
  aliases?: string[];
  [key: string]: unknown;
}

// The fields the note schema reads. Its JSON Schema lists them, so they win over a frontmatter field of a plugin, as
// with a schema of a collection, and the plugins have the others.
const createNoteJsonSchema = (title: object, aliases: object) => ({
  type: "object",
  properties: {
    title,
    description: { type: "string" },
    icon: { type: "string" },
    full: { type: "boolean" },
    aliases,
  },
});
const nameListSchema = { type: "array", items: { type: "string" } };

/**
 * Reads the frontmatter of a note as the vault schema of `fumadocs-obsidian` does: a title that is a number or a
 * boolean becomes text, an alias is a name or a list of names, and the fields it doesn't list are kept.
 */
const noteSchema: StandardSchemaV1<unknown, Partial<ObsidianPageData>> = {
  "~standard": {
    version: 1,
    vendor: "vuesho",
    jsonSchema: {
      input: () =>
        createNoteJsonSchema(
          { type: ["string", "number", "boolean"] },
          { anyOf: [{ type: "string" }, nameListSchema] },
        ),
      output: () => createNoteJsonSchema({ type: "string" }, nameListSchema),
    },
    validate(value) {
      const isObject = typeof value === "object" && value !== null && !Array.isArray(value);
      const out: Record<string, unknown> = isObject ? { ...value } : {};

      const issues: StandardSchemaV1.Issue[] = [];
      const check = (key: string, ok: (value: unknown) => boolean, message: string) => {
        if (out[key] === undefined || out[key] === null) delete out[key];
        else if (!ok(out[key])) issues.push({ message, path: [key] });
      };

      if (["number", "boolean"].includes(typeof out.title)) out.title = String(out.title);
      if (typeof out.aliases === "string") out.aliases = [out.aliases];

      check("title", (title) => typeof title === "string", "expected a string");
      check("description", (text) => typeof text === "string", "expected a string");
      check("icon", (icon) => typeof icon === "string", "expected a string");
      check("full", (full) => typeof full === "boolean", "expected a boolean");
      check(
        "aliases",
        (aliases) => Array.isArray(aliases) && aliases.every((alias) => typeof alias === "string"),
        "expected a string or a list of strings",
      );

      return issues.length > 0 ? { issues } : { value: out };
    },
  },
};

/** The extensions of the notes of a vault, and of its data files; any other file is a medium. */
const NOTE_EXTENSIONS = new Set([".md", ".mdx"]);
const DATA_EXTENSIONS = new Set([".json", ".yaml", ".yml", ".toml"]);

/** The meta files of a folder: `meta.json`, and `meta.<lang>.json` for a language. */
const META_FILE = /^meta(\.[^.]+)?\.json$/;

/** The order of the formats of files, which a name links to first. */
const FORMAT_RANK = { content: 0, data: 1, media: 2 } as const;

export interface CreateObsidianOptions<
  Note extends StandardSchemaV1 = StandardSchemaV1,
  Meta extends StandardSchemaV1 = StandardSchemaV1,
> {
  /**
   * The folder of the vault, relative to the root of the project. The build copies the files of it that the server reads
   * into a built server's output, while a vault outside the project, given by its absolute path, is read where it is.
   */
  dir: string;
  /**
   * Validates the frontmatter of each note, like a Zod object. A note without a `title` has the name of its file.
   * @defaultValue the frontmatter as Obsidian tolerates it, with every field kept
   */
  schema?: Note;
  /**
   * Validates each meta file.
   * @defaultValue the fields of `metaSchema`
   */
  metaSchema?: Meta;
  /**
   * Glob patterns of the files of the vault, relative to `dir`. Files and folders starting with `.` are left out.
   * @defaultValue ["**\/*"]
   */
  include?: string[];
  /**
   * Gives the URL of a medium by its path from the vault, for media served elsewhere, like a copy of the vault in
   * `public/` or a CDN. Return `undefined` to serve the medium from the route of the files.
   * @defaultValue the route of the files
   */
  url?: (vaultPath: string) => string | undefined;
  /**
   * markdown-it plugins that the notes are parsed with, after the syntax of Obsidian, as `remarkPlugins` of
   * `fumadocs-obsidian`. The Markdown of the config doesn't apply to the notes.
   */
  markdownItPlugins?: MarkdownOptions["markdownItPlugins"];
  /**
   * The route that serves the media of the vault, like `![[diagram.png]]`, which are the files of `include` that aren't
   * notes or data files, and no other vault of the site. A server reads them from the vault, and a build writes them.
   * @defaultValue `{ path: "/obsidian-files" }`
   */
  files?: { path: string };
}

/** An Obsidian vault, made by `createObsidian()`. */
export interface Obsidian<
  Page extends PageData = ObsidianPageData,
  Meta extends MetaData = MetaData,
> {
  /** Creates a dynamic content source of the notes of the vault, which the server reads at runtime. */
  source(options?: LocalSourceOptions): Source<{ pageData: Page; metaData: Meta }>;
}

type NoteSchema = StandardSchemaV1<unknown, Omit<PageData, "title"> & { title?: string }>;

/** The data of a note: the output of its schema, with the name of its file as the title it lacks. */
type NoteData<Schema extends NoteSchema> = StandardSchemaV1.InferOutput<Schema> & { title: string };

/** What `parse` gives for a file of the vault, before the vault is built. */
type ParsedFile =
  | {
      format: "content";
      /** The frontmatter, whose other fields a schema of the site may keep as they are written, like `aliases`. */
      data: StandardSchemaV1.InferOutput<NoteSchema> & Record<string, unknown>;
      /** The Markdown after the frontmatter. */
      body: string;
    }
  | { format: "data"; meta?: SourceFile }
  | { format: "media" };

/**
 * Reads an Obsidian vault as a content source at runtime, like `fumadocs-obsidian`. Its notes are pages whose Markdown
 * has the syntax of Obsidian, without Vue's or HTML, and its wikilinks, embeds and aliases resolve across the vault.
 * `obsidianPlugin()` renders the notes and serves the media of the vault. A read of the vault parses only the notes that
 * changed, and a medium is read only for the size of an image.
 */
export function createObsidian<
  Schema extends NoteSchema = typeof noteSchema,
  MetaSchema extends StandardSchemaV1<unknown, MetaData> = StandardSchemaV1<unknown, MetaData>,
>({
  dir,
  include = ["**/*"],
  schema = noteSchema as never,
  metaSchema = defaultMetaSchema as never,
  url,
  markdownItPlugins = [],
  files = { path: "/obsidian-files" },
}: CreateObsidianOptions<Schema, MetaSchema>): Obsidian<
  NoteData<Schema>,
  StandardSchemaV1.InferOutput<MetaSchema>
> {
  // HTML stays off, since the notes of a vault are content that the site receives.
  const md = markdownIt({ linkify: true }).use(pageMarkdownSyntax).use(obsidianSyntax);
  for (const plugin of markdownItPlugins) {
    if (Array.isArray(plugin)) md.use(...plugin);
    else md.use(plugin);
  }

  const folder: LocalContent = createLocalContent(
    async (file): Promise<ParsedFile> => {
      // The files of a vault by their format, as `fumadocs-obsidian` sorts them.
      const ext = path.extname(file.path).toLowerCase();
      if (DATA_EXTENSIONS.has(ext)) {
        if (!META_FILE.test(path.posix.basename(file.path))) return { format: "data" };

        const meta = await parseMeta(file, metaSchema);
        return {
          format: "data",
          meta: { ...meta, path: file.path, absolutePath: file.absolutePath },
        };
      }
      if (!NOTE_EXTENSIONS.has(ext)) return { format: "media" };

      const { data: frontmatter, body } = parseFrontmatter(await file.read());
      // The site validates the frontmatter fields of its plugins too. The default note schema keeps every field, but
      // declares none of theirs.
      const data = await getSiteContext().validateFrontmatter(schema as NoteSchema, frontmatter);
      return { format: "content", data, body };
    },
    {
      dir,
      include,
      files: {
        ...files,
        url,
        // The route serves the media of the vault, like images, and never a note, a data file or a file outside
        // `include`.
        serve: (_file, entry) => entry?.parsed.format === "media",
      },
      // Every note resolves names in the whole vault, so each read builds one vault, and a change of any file builds
      // another.
      build(entries) {
        const files = new Map<string, VaultFile>();
        for (const { path: file, parsed } of entries) {
          if (parsed.format !== "content") {
            files.set(file, { format: parsed.format, path: file });
            continue;
          }

          // The aliases of a note, which a schema of the site may keep as they are written: a name or a list of names.
          const { aliases } = parsed.data;
          let names: string[] = [];
          if (typeof aliases === "string") {
            names = [aliases];
          } else if (Array.isArray(aliases)) {
            names = aliases.filter((alias) => typeof alias === "string");
          }

          files.set(file, { format: "content", path: file, aliases: names, content: parsed.body });
        }

        // The vault of the files, which finds a file by a path relative to `from`, starting with `./` or `../`, by its
        // path from the vault, with or without its extension, or else by its name or an alias of a note.
        const byPath = new Map<string, VaultFile>();
        const byName = new Map<string, VaultFile>();
        // Of two files of one name, the one Obsidian links to: a note before an attachment, then the shortest path.
        const add = (map: Map<string, VaultFile>, key: string, file: VaultFile) => {
          const own = map.get(key);
          if (!own) {
            map.set(key, file);
            return;
          }

          const format = FORMAT_RANK[own.format] - FORMAT_RANK[file.format];
          const depth = own.path.split("/").length - file.path.split("/").length;
          let ownFirst = own.path <= file.path;
          if (format !== 0) ownFirst = format < 0;
          else if (depth !== 0) ownFirst = depth < 0;

          map.set(key, ownFirst ? own : file);
        };
        for (const file of files.values()) {
          const { dir, name, base } = path.posix.parse(file.path);
          add(byName, name, file);
          add(byName, base, file);
          for (const alias of file.aliases ?? []) add(byName, alias, file);

          add(byPath, dir ? `${dir}/${name}` : name, file);
          byPath.set(file.path, file);
        }
        const vault: Vault = {
          dir: folder.dir,
          files,
          resolve(name, from) {
            if (name.startsWith("./") || name.startsWith("../")) {
              return byPath.get(path.posix.join(path.posix.dirname(from), name));
            }

            return byPath.get(name) ?? byName.get(name);
          },
        };

        const out: SourceFile[] = [];
        for (const { path: file, absolutePath, parsed } of entries) {
          if (parsed.format === "data" && parsed.meta) out.push(parsed.meta);
          if (parsed.format !== "content") continue;

          // Names resolve in the vault of this read.
          const note: Note = {
            async render(ctx, page): Promise<RenderedNote> {
              const own = files.get(file)!;
              const from = path.join(vault.dir, own.path);
              const tokens = md.parse(own.content ?? "", { vault, file: from, page: own.path });

              const sizes: Promise<void>[] = [];
              for (const token of tokens) {
                for (const child of token.children ?? []) {
                  // The URL of a file that a link or an image names is relative to the note.
                  const target = child.meta?.file as VaultFile | undefined;
                  if (!target) continue;

                  const attr = child.type === "image" ? "src" : "href";
                  const href = String(child.attrGet(attr));
                  if (target.format === "content") {
                    child.attrSet(attr, ctx.getLoader().resolveHref(href, page));
                    continue;
                  }

                  const url = folder.src(encodeURI(href), from);
                  if (url === undefined) continue;

                  // The link component of the site takes a path without the base path, which it adds.
                  if (attr === "href") {
                    child.attrSet(attr, url);
                    continue;
                  }

                  child.attrSet(attr, ctx.addBasePath(url));
                  sizes.push(
                    probe(path.join(vault.dir, target.path)).then(
                      ({ width, height }) => {
                        child.attrSet("width", String(width));
                        child.attrSet("height", String(height));
                      },
                      // An image whose size can't be read has none.
                      () => {},
                    ),
                  );
                }
              }

              // markdown-it highlights synchronously, so the code blocks of the tokens are highlighted first, with the
              // site's highlighter, and `highlight` gives them.
              const blocks = new Map<string, string>();
              const renderAttributes = (attributes: Record<string, string>) =>
                Object.entries(attributes)
                  .map(([name, value]) => ` ${name}="${md.utils.escapeHtml(value)}"`)
                  .join("");
              for (const { type, info, content } of tokens) {
                if (type !== "fence") continue;

                const lang = md.utils.unescapeAll(info).trim().split(/\s+/)[0] ?? "";
                const { pre, code, html } = await highlightCode(content.replace(/\n$/, ""), {
                  lang: lang || "plaintext",
                });
                const block = `<pre${renderAttributes(pre)}><code${renderAttributes(code)}>${html}</code></pre>`;
                blocks.set(`${lang}\n${content}`, block);
              }
              await Promise.all(sizes);

              const options = {
                ...md.options,
                highlight: (content: string, lang: string) =>
                  blocks.get(`${lang}\n${content}`) ?? "",
              };
              // Without a file, the nodes have no positions in the HTML, which the browser doesn't need.
              const html = md.renderer.render(tokens, options, {});
              const tree = fromParse5(parseFragment(html)) as Root;

              return {
                tree,
                toc: buildToc(tokens),
                structuredData: extractStructuredData(tokens),
              };
            },
          };
          const title = parsed.data.title ?? path.posix.parse(file).name;
          const data = { ...parsed.data, title, [noteKey]: note } as PageData;
          out.push({ type: "page", path: file, absolutePath, data });
        }

        return out;
      },
    },
  );

  return {
    source(options) {
      // A source of a vault has the fields of the source of its folder but not its key, so `localContentPlugin()`
      // leaves the vault to `obsidianPlugin()`.
      const { baseDir, staleTime, files } = folder.source(options) as Source & LocalSourceOptions;
      return { baseDir, staleTime, files, [vaultKey]: folder } as never;
    },
  };
}

/** Declares the body that the notes of the Obsidian plugin have. */
export type ObsidianPluginTypes = {
  bodies: {
    obsidian: {
      /** The note, as a tree of HTML. */
      tree: Root;
    };
  };
};

/**
 * Renders the notes of every vault of `createObsidian()`, like `fumadocs-obsidian/press`, with their table of contents,
 * search data, Markdown and `date`. Its theme renders the body `obsidian` of the notes with the Markdown elements of
 * `vuesho/components` and the callouts of Obsidian. It serves every vault with `serveFolders()` of
 * `@vuesho/local-content`: its media at the route of its files, the files that a built server reads in its output, and
 * in development a reload of the page when the vault changes, also a vault without a note yet.
 */
export function obsidianPlugin<C extends AppShape>(): Plugin<C, ObsidianPluginTypes> {
  // A note is rendered once per start of the site, which has its own base path, and per language, whose pages it links.
  const renderedNotes = createCache<Promise<RenderedNote>>();
  const getRenderedNote = (ctx: Context, page: AppShape["page"]) => {
    const note = getNote(page);
    return note && renderedNotes([note, ctx, page.locale ?? ""], () => note.render(ctx, page));
  };

  return {
    name: "obsidian",
    theme: "@vuesho/obsidian/theme",
    stylesheet: "@vuesho/obsidian/css/obsidian.css",
    ...serveFolders(vaultKey),
    async getPageBody(page) {
      const note = await getRenderedNote(this, page);
      return note && { type: "obsidian", props: { tree: note.tree } };
    },
    async getPageToc(page) {
      return (await getRenderedNote(this, page))?.toc;
    },
    async getPageStructuredData(page) {
      return (await getRenderedNote(this, page))?.structuredData;
    },
    getPageCreatedAt(page) {
      const { date } = page.data as { date?: Date | string };
      if (!getNote(page) || date === undefined) return;

      const createdAt = new Date(date);
      if (Number.isNaN(createdAt.getTime())) {
        throw new VueshoError(
          `The note "${page.path}" has the date ${JSON.stringify(String(date))}, which is not a date: write it like 2026-01-31.`,
        );
      }

      return createdAt;
    },
    /**
     * The Markdown of a note is the text of its search data, as `fumadocs-obsidian` gives it. The source of a note has
     * the syntax of Obsidian, which has no Markdown form, and writing Markdown from the tokens of a markdown-it plugin
     * would need the source offsets of inline tokens, which markdown-it doesn't give.
     */
    async getPageText(page) {
      const note = await getRenderedNote(this, page);
      return note?.structuredData.contents.map((item) => item.content).join("\n\n");
    },
  };
}
