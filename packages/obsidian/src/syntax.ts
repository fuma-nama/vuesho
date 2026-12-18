import path from "node:path";
import Slugger from "github-slugger";
import type { MarkdownIt, StateBlock, StateCore, StateInline } from "markdown-it";

export interface VaultFile {
  format: "content" | "data" | "media";
  path: string;
  aliases?: readonly string[];
  content?: string;
}

export interface Vault {
  dir: string;
  files: ReadonlyMap<string, VaultFile>;
  resolve: (name: string, from: string) => VaultFile | undefined;
}

type ObsidianEnv = {
  vault?: Vault;
  file: string;
  page?: string;
  embedding?: string[];
};

const WIKILINK = /(!?)\[\[((?:[^\]\n]|\\\])+)\]\]/y;

function matchWikilink(text: string, at: number) {
  WIKILINK.lastIndex = at;
  return WIKILINK.exec(text);
}

const WIKILINK_CONTENT =
  /^(?<name>(?:\\#|\\\||[^#|])*)(?:#(?<heading>(?:\\\||[^|])+))?(?:\|(?<alias>.+))?$/;
const CALLOUT_LINE = /^\[!([\w-]+)\]([+-])?[ \t]*/;
// The id follows a space or starts a line, so a caret inside text, like `10^-3`, is text.
const BLOCK_ANCHOR = /(?:^|(?<=\n)|[ \t]+)\^([\w-]+)$/;

const toHeadingHash = (heading: string) =>
  heading.startsWith("^") ? heading : new Slugger().slug(heading);

const getNotePath = (env: ObsidianEnv) =>
  env.vault && path.relative(env.vault.dir, env.file).split(path.sep).join("/");

function toHref(file: VaultFile, from: string, heading?: string) {
  let href = path.posix
    .relative(path.posix.dirname(from), file.path)
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  if (!href.startsWith("../")) href = `./${href}`;

  return heading ? `${href}#${toHeadingHash(heading)}` : href;
}

function inlineComment(state: StateInline): boolean {
  if (!state.src.startsWith("%%", state.pos)) return false;

  const end = state.src.indexOf("%%", state.pos + 2);
  if (end < 0) return false;

  state.pos = end + 2;
  return true;
}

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

function decode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    // A URL that isn't percent-encoded resolves as written.
    return text;
  }
}

function markdownLinks(state: StateCore) {
  const env = state.env as ObsidianEnv;
  const from = getNotePath(env);
  if (!env.vault || from === undefined) return;

  const vault = env.vault;
  const page = env.page ?? from;
  for (const token of state.tokens) {
    for (const child of token.children ?? []) {
      if (child.meta?.wikilink) continue;

      let attr: "href" | "src";
      if (child.type === "link_open") attr = "href";
      else if (child.type === "image") attr = "src";
      else continue;

      const url = child.attrGet(attr);
      if (typeof url !== "string" || !url || /^([a-z][a-z\d+.-]*:|\/)/i.test(url)) continue;

      const at = url.indexOf("#");
      const name = decode(at < 0 ? url : url.slice(0, at));
      const heading = at < 0 ? undefined : decode(url.slice(at + 1));
      if (!name) {
        if (child.type === "link_open" && heading) {
          child.attrSet(attr, `#${toHeadingHash(heading)}`);
        }
        continue;
      }

      const file = vault.resolve(name, from);
      if (!file) continue;

      child.attrSet(attr, toHref(file, page, child.type === "image" ? undefined : heading));
      child.meta = { ...child.meta, file };
    }
  }
}

function wikilink(state: StateInline, silent: boolean): boolean {
  const char = state.src.charCodeAt(state.pos);
  if (char !== 0x5b && char !== 0x21) return false;

  const match = matchWikilink(state.src, state.pos);
  if (!match) return false;

  const found = resolveWikilink(state.env as unknown as ObsidianEnv, match[2]!);
  const embed = match[1] === "!";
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
    const open = state.push("link_open", "a", 1);
    open.attrs = [["href", self ? `#${toHeadingHash(heading!)}` : toHref(file, page, heading)]];
    open.meta = self ? { wikilink: true } : { wikilink: true, file };
    state.push("text", "", 0).content = embed ? match[2]! : (alias ?? match[2]!);
    state.push("link_close", "a", -1);
  }

  state.pos += match[0].length;
  return true;
}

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
  token.hidden = true;

  state.line = startLine + 1;
  return true;
}

// The paragraph ends and is trimmed as markdown-it's paragraph rule does it, with the terminators that rule runs.
function blockAnchor(state: StateBlock, startLine: number, _: number, silent: boolean): boolean {
  if (silent || state.sCount[startLine]! - state.blkIndent >= 4) return false;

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

function createTagToken(state: StateCore, name: string, nesting: 1 | -1, calloutType?: string) {
  const type = `${name.replaceAll("-", "_")}_${nesting > 0 ? "open" : "close"}`;
  const token = new state.Token(type, name, nesting);
  token.block = true;
  if (calloutType) token.attrs = [["type", calloutType]];
  return token;
}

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
    const children = inline.children!;
    const breakIndex = children.findIndex(
      (child) => child.type === "softbreak" || child.type === "hardbreak",
    );
    const title = breakIndex < 0 ? children : children.slice(0, breakIndex);
    const rest = breakIndex < 0 ? [] : children.slice(breakIndex + 1);
    inline.children = title;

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

    const hasTitle = title.some((child) => child.type !== "text" || child.content.length > 0);
    const replaced = [
      createTagToken(state, "obsidian-callout", 1, match[1]!.toLowerCase()),
      createTagToken(state, "obsidian-callout-title", 1),
      ...(hasTitle ? tokens.slice(i + 1, i + 4) : []),
      createTagToken(state, "obsidian-callout-title", -1),
      createTagToken(state, "obsidian-callout-body", 1),
      ...body,
      createTagToken(state, "obsidian-callout-body", -1),
      createTagToken(state, "obsidian-callout", -1),
    ];
    tokens.splice(i, close - i + 1, ...replaced);
  }
}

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

function embeds(state: StateCore) {
  const env = state.env as ObsidianEnv;
  const { tokens } = state;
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
