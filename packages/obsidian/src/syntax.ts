import path from "node:path";
import Slugger from "github-slugger";
import type { MarkdownIt, StateBlock, StateCore, StateInline } from "markdown-it";

/** A file of a vault: a note, a data file, or a medium, which is never read but for the size of an image. */
export interface VaultFile {
  format: "content" | "data" | "media";
  /** The path from the vault. */
  path: string;
  /** The other names of a note. */
  aliases?: readonly string[];
  /** The Markdown of a note, without its frontmatter. */
  content?: string;
}

/** The files of a vault as one read found them, and how a name in a note finds one. */
export interface Vault {
  /** The absolute path of the vault. */
  dir: string;
  files: ReadonlyMap<string, VaultFile>;
  /** Finds a file by its name in a note at `from`, a path of the vault. */
  resolve: (name: string, from: string) => VaultFile | undefined;
}

type ObsidianEnv = {
  vault?: Vault;
  /** The absolute path of the file being parsed, which names resolve from. */
  file: string;
  /** The path from the vault of the note that renders, which the URLs of files are relative to. @defaultValue that of `file` */
  page?: string;
  /** The notes that embed the note being parsed, from the one that renders, by their paths from the vault. */
  embedding?: string[];
};

const WIKILINK = /(!?)\[\[((?:[^\]\n]|\\\])+)\]\]/y;

/** The wikilink at `at` in a text, read where it is rather than from a copy of the rest of the text. */
function matchWikilink(text: string, at: number) {
  WIKILINK.lastIndex = at;
  return WIKILINK.exec(text);
}

/** The inside of a wikilink: the name, the heading after `#` and the alias after `|`. */
const WIKILINK_CONTENT =
  /^(?<name>(?:\\#|\\\||[^#|])*)(?:#(?<heading>(?:\\\||[^|])+))?(?:\|(?<alias>.+))?$/;
const CALLOUT_LINE = /^\[!(\w+)\]([+-])?[ \t]*/;
const BLOCK_ANCHOR = /(?<!\\)[ \t]*\^([\w-]+)$/;

/** The hash of a heading in a link: its slug, or the id of a block, `^id`, as it is. */
const toHeadingHash = (heading: string) =>
  heading.startsWith("^") ? heading : new Slugger().slug(heading);

/** The path of the note in its vault, which links resolve from. */
const getNotePath = (env: ObsidianEnv) =>
  env.vault && path.relative(env.vault.dir, env.file).split(path.sep).join("/");

/** The URL of a file relative to the note at `from`, with the hash of a heading. */
function toHref(file: VaultFile, from: string, heading?: string) {
  let href = path.posix.relative(path.posix.dirname(from), file.path);
  if (!href.startsWith("../")) href = `./${href}`;

  return heading ? `${href}#${toHeadingHash(heading)}` : href;
}

/** Leaves out a comment in text, `%% … %%`. */
function inlineComment(state: StateInline): boolean {
  if (!state.src.startsWith("%%", state.pos)) return false;

  const end = state.src.indexOf("%%", state.pos + 2);
  if (end < 0) return false;

  state.pos = end + 2;
  return true;
}

/** Leaves out a comment that starts and ends a line, on one line or several. */
function blockComment(state: StateBlock, startLine: number, endLine: number, silent: boolean) {
  const start = state.bMarks[startLine]! + state.tShift[startLine]!;
  if (state.sCount[startLine]! - state.blkIndent >= 4 || !state.src.startsWith("%%", start)) {
    return false;
  }

  const end = state.src.indexOf("%%", start + 2);
  if (end < 0) return false;

  let line = startLine;
  while (line < endLine && state.eMarks[line]! < end + 2) line++;
  if (line >= endLine || state.src.slice(end + 2, state.eMarks[line]).trim()) return false;

  if (!silent) state.line = line + 1;
  return true;
}

/** The file that the inside of a wikilink names, with its parts, or none for a name that resolves to nothing. */
function resolveWikilink(env: ObsidianEnv, content: string) {
  const from = getNotePath(env);
  if (!env.vault || from === undefined) return;

  const page = env.page ?? from;
  const groups = WIKILINK_CONTENT.exec(content)?.groups as
    | { name: string; heading?: string; alias?: string }
    | undefined;
  if (!groups) return;

  const { name, heading, alias } = groups;
  const self = name.length === 0 && heading !== undefined;
  const file = self ? env.vault.files.get(from) : env.vault.resolve(name, from);
  return file && { page, file, name, heading, alias, self };
}

/**
 * A Markdown link or image, `[text](Note.md#Heading)`, resolves in the vault as `fumadocs-obsidian` resolves it: its
 * URL is percent-decoded, a path starting with `./` or `../` is relative to the note, another is a path of the vault
 * or a name, and a heading is slugged. A URL with a scheme, a path from the root and a name that resolves to nothing
 * stay as written. The token of a link or an image that resolves has the file in `meta.file`.
 */
function markdownLinks(state: StateCore) {
  const env = state.env as ObsidianEnv;
  const from = getNotePath(env);
  if (!env.vault || from === undefined) return;

  const vault = env.vault;
  const page = env.page ?? from;
  for (const token of state.tokens) {
    for (const child of token.children ?? []) {
      // A wikilink or an embed has its URL resolved already.
      if (child.meta?.wikilink) continue;

      let attr: "href" | "src";
      if (child.type === "link_open") attr = "href";
      else if (child.type === "image") attr = "src";
      else continue;

      const url = child.attrGet(attr);
      if (typeof url !== "string" || !url || /^([a-z][a-z\d+.-]*:|\/)/i.test(url)) continue;

      let decoded = url;
      try {
        decoded = decodeURI(url);
      } catch {
        // A URL that isn't percent-encoded resolves as written.
      }

      const at = decoded.indexOf("#");
      const name = at < 0 ? decoded : decoded.slice(0, at);
      const heading = at < 0 ? undefined : decoded.slice(at + 1);
      if (!name) {
        if (child.type === "link_open" && heading)
          child.attrSet(attr, `#${toHeadingHash(heading)}`);
        continue;
      }

      const file = vault.resolve(name, from);
      if (!file) continue;

      child.attrSet(attr, toHref(file, page, child.type === "image" ? undefined : heading));
      child.meta = { ...child.meta, file };
    }
  }
}

/** Parses a wikilink, `[[name#heading|alias]]`, or an embed, `![[name]]`, in text. */
function wikilink(state: StateInline, silent: boolean): boolean {
  const char = state.src.charCodeAt(state.pos);
  if (char !== 0x5b && char !== 0x21) return false;

  const match = matchWikilink(state.src, state.pos);
  if (!match) return false;

  const found = resolveWikilink(state.env as unknown as ObsidianEnv, match[2]!);
  const embed = match[1] === "!";
  // A name that resolves to nothing stays as written.
  if (!found || (embed && found.file.format === "data")) return false;
  if (silent) return true;

  const { page, file, name, heading, alias, self } = found;
  if (embed && file.format === "media") {
    const token = state.push("image", "img", 0);
    token.attrs = [
      ["src", toHref(file, page)],
      ["alt", ""],
    ];

    const text = new state.Token("text", "", 0);
    text.content = name;
    token.children = [text];
    token.content = name;
    token.meta = { wikilink: true, file };
  } else {
    // Anything else becomes a link, and an embed of a note in text becomes a link to the note.
    const open = state.push("link_open", "a", 1);
    open.attrs = [["href", self ? `#${toHeadingHash(heading!)}` : toHref(file, page, heading)]];
    open.meta = self ? { wikilink: true } : { wikilink: true, file };
    state.push("text", "", 0).content = embed ? match[2]! : (alias ?? match[2]!);
    state.push("link_close", "a", -1);
  }

  state.pos += match[0].length;
  return true;
}

/**
 * An embed of a note on a line of its own, `![[Note]]`, `![[Note#Heading]]` or `![[Note#^block]]`, becomes a token
 * `obsidian_embed` with the note and the heading in `meta`, which the rule `obsidian_embeds` replaces with the blocks of the note.
 */
function embedLine(state: StateBlock, startLine: number, _: number, silent: boolean): boolean {
  if (state.sCount[startLine]! - state.blkIndent >= 4) return false;

  const start = state.bMarks[startLine]! + state.tShift[startLine]!;
  const line = state.src.slice(start, state.eMarks[startLine]).trimEnd();
  const match = matchWikilink(line, 0);
  if (!match || match[1] !== "!" || match[0].length !== line.length) return false;

  const found = resolveWikilink(state.env as unknown as ObsidianEnv, match[2]!);
  if (!found || found.file.format !== "content") return false;
  if (silent) return true;

  const token = state.push("obsidian_embed", "", 0);
  token.meta = { file: found.file, heading: found.heading };
  token.map = [startLine, startLine + 1];
  // An embed that the rule leaves, of a note that embeds itself, renders nothing.
  token.hidden = true;

  state.line = startLine + 1;
  return true;
}

/**
 * A paragraph whose last line ends with a block anchor, `^id`, goes in a `<section>` with the id. It is made in the block
 * pass, so that an embed of the block in another note finds it. The paragraph ends and is trimmed as the paragraph rule
 * of markdown-it does it: at a blank line, or at a line that a terminator of a paragraph starts. The terminators run
 * with the parent type `paragraph`, so a list item interrupts the paragraph only when it isn't empty and, if it is
 * ordered, starts at 1.
 */
function blockAnchor(state: StateBlock, startLine: number, _: number, silent: boolean): boolean {
  if (silent || state.sCount[startLine]! - state.blkIndent >= 4) return false;

  // The end of the paragraph, found with the terminators that the paragraph rule runs.
  const terminators = state.md.block.ruler.getRules("paragraph");
  const endLine = state.lineMax;
  const parentType = state.parentType;
  state.parentType = "paragraph";
  let nextLine = startLine + 1;
  for (; nextLine < endLine && !state.isEmpty(nextLine); nextLine++) {
    if (state.sCount[nextLine]! - state.blkIndent > 3 || state.sCount[nextLine]! < 0) continue;
    if (terminators.some((rule) => rule(state, nextLine, endLine, true))) break;
  }
  state.parentType = parentType;

  const lines = state.getLines(startLine, nextLine, state.blkIndent, false);
  const content = state.md.utils.asciiTrim(lines);
  const match = BLOCK_ANCHOR.exec(content);
  if (!match) return false;

  state.line = startLine;
  state.push("obsidian_section_open", "section", 1).attrs = [["id", `^${match[1]}`]];

  const open = state.push("paragraph_open", "p", 1);
  open.map = [startLine, nextLine];
  const inline = state.push("inline", "", 0);
  inline.content = content.slice(0, match.index);
  inline.map = [startLine, nextLine];
  inline.children = [];
  state.push("paragraph_close", "p", -1);

  state.line = nextLine;
  state.push("obsidian_section_close", "section", -1);
  return true;
}

/** A token that markdown-it writes as the tag `name`, like `<obsidian-callout>`, which the body renders as a component. */
function createTagToken(state: StateCore, name: string, nesting: 1 | -1, calloutType?: string) {
  const type = `${name.replaceAll("-", "_")}_${nesting > 0 ? "open" : "close"}`;
  const token = new state.Token(type, name, nesting);
  token.block = true;
  if (calloutType) token.attrs = [["type", calloutType]];
  return token;
}

/** A quote whose first line is `[!type] Title` is a callout, with its title and then its body. */
function callouts(state: StateCore) {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i]!;
    const inline = tokens[i + 2];
    if (open.type !== "blockquote_open" || tokens[i + 1]?.type !== "paragraph_open" || !inline) {
      continue;
    }

    const first = inline.children?.[0];
    const match = first?.type === "text" ? CALLOUT_LINE.exec(first.content) : null;
    if (!match) continue;

    let close = i + 1;
    while (!(tokens[close]!.type === "blockquote_close" && tokens[close]!.level === open.level)) {
      close++;
    }

    first!.content = first!.content.slice(match[0].length);
    // The title is the first line, and the rest of the paragraph starts the body.
    const children = inline.children!;
    const breakIndex = children.findIndex(
      (child) => child.type === "softbreak" || child.type === "hardbreak",
    );
    const title = breakIndex < 0 ? children : children.slice(0, breakIndex);
    const rest = breakIndex < 0 ? [] : children.slice(breakIndex + 1);
    inline.children = title;

    // The text after the title is a paragraph of the body.
    const body = tokens.slice(i + 4, close);
    if (rest.length > 0) {
      const text = new state.Token("inline", "", 0);
      text.children = rest;
      text.map = inline.map;
      body.unshift(
        new state.Token("paragraph_open", "p", 1),
        text,
        new state.Token("paragraph_close", "p", -1),
      );
    }

    const replaced = [
      createTagToken(state, "obsidian-callout", 1, match[1]!.toLowerCase()),
      createTagToken(state, "obsidian-callout-title", 1),
      ...tokens.slice(i + 1, i + 4),
      createTagToken(state, "obsidian-callout-title", -1),
      createTagToken(state, "obsidian-callout-body", 1),
      ...body,
      createTagToken(state, "obsidian-callout-body", -1),
      createTagToken(state, "obsidian-callout", -1),
    ];
    tokens.splice(i, close - i + 1, ...replaced);
  }
}

/**
 * The markdown-it plugin that the notes of a vault are parsed with, which reads the syntax of Obsidian as the remark
 * plugins of `fumadocs-obsidian` read it. Comments are left out, a wikilink becomes a link to the file it names, an
 * embed becomes the image of a medium or the note in its place, a callout becomes an
 * `<obsidian-callout>` with its title and its body, and a block anchor becomes a `<section>` with the id. Names
 * resolve in the vault of the environment of the parse, `env.vault`, from the file being parsed, `env.file`.
 */
export function obsidianSyntax(md: MarkdownIt): void {
  md.block.ruler.before("paragraph", "obsidian_comment", blockComment);
  md.block.ruler.before("paragraph", "obsidian_embed", embedLine);
  md.block.ruler.before("paragraph", "obsidian_block_anchor", blockAnchor);
  md.inline.ruler.after("backticks", "obsidian_comment", inlineComment);
  md.inline.ruler.before("link", "obsidian_wikilink", wikilink);
  md.core.ruler.after("inline", "obsidian_links", markdownLinks);
  // After the links of the note resolve from it, and before the ids of headings, which `pageMarkdownSyntax` gives.
  md.core.ruler.after("obsidian_links", "obsidian_embeds", embeds);
  md.core.ruler.push("obsidian_callouts", callouts);
}

/**
 * Puts the note in place of each embed of a note on a line of its own, parsed with its own file so that its names
 * resolve from it: the section of a heading, to the next heading of the same or a higher level, the block of an anchor,
 * or else the whole note. An embed of a note that embeds the note where it is renders nothing. It runs before the ids
 * of headings, so they come from one slugger over the note with the notes it embeds.
 */
function embeds(state: StateCore) {
  const env = state.env as ObsidianEnv;
  const { tokens } = state;
  // From the end, so a splice moves none of the embeds before it.
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (tokens[i]!.type !== "obsidian_embed") continue;

    const { file: note, heading } = tokens[i]!.meta as { file: VaultFile; heading?: string };
    const embedding = env.embedding ?? [getNotePath(env)!];
    if (embedding.includes(note.path)) continue;

    const noteEnv: ObsidianEnv = {
      vault: env.vault,
      file: path.join(env.vault!.dir, note.path),
      page: env.page,
      embedding: [...embedding, note.path],
    };
    let parsed = state.md.parse(note.content ?? "", noteEnv);

    if (heading !== undefined) {
      const id = toHeadingHash(heading);
      const start = parsed.findIndex((token) => token.nesting === 1 && token.attrGet("id") === id);
      const open = parsed[start];

      let end = start + 1;
      if (open?.type === "heading_open") {
        for (; end < parsed.length && parsed[end]!.level >= open.level; end++) {
          if (parsed[end]!.type === "heading_open" && parsed[end]!.tag <= open.tag) break;
        }
      } else if (open) {
        while (parsed[end]!.level !== open.level) end++;
        end++;
      }

      parsed = open ? parsed.slice(start, end) : [];
    }

    tokens.splice(i, 1, ...parsed);
  }
}
