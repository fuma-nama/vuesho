import type { Checker, JSDocTagInfo, Symbol as TsSymbol, Type } from "typescript/sync";
import { md } from "vuesho/client";
import type { RawTag } from ".";

/** The JSDoc of a symbol and its tags, with the inline links of a tag as Markdown. */
export interface DocComment {
  description: string;
  tags: RawTag[];
}

// The target of a link to another site.
const URL_TARGET = /^[a-z][\w+.-]*:\/\//i;

const INLINE_LINK = /\{@(link|linkcode|linkplain)\s+([^}]*)\}/g;

/**
 * Reads the JSDoc of `symbol`, of every declaration of it and of the one it inherits, as TypeScript reads it for its
 * quick info. `owner` is the type that has the symbol as a property, whose base types its tags are inherited from.
 */
export function readDocComment(checker: Checker, symbol: TsSymbol, owner?: Type): DocComment {
  const tags: RawTag[] = [];
  for (const { name, text = "" } of readTags(checker, symbol, owner)) {
    tags.push({ name, text: text.replace(INLINE_LINK, writeLink) });
  }

  return { description: checker.getDocumentationCommentOfSymbol(symbol), tags };
}

// TypeScript 7 inherits the description of a member that a class or an interface declares again without a comment, but
// not its tags, as TypeScript 6 did.
function readTags(checker: Checker, symbol: TsSymbol, owner?: Type): readonly JSDocTagInfo[] {
  const tags = checker.getJsDocTagsOfSymbol(symbol);
  if (tags.length > 0 || !owner) return tags;

  for (const base of owner.getBaseTypes() ?? []) {
    const inherited = checker.getPropertyOfType(base, symbol.name);
    const baseTags = inherited ? readTags(checker, inherited, base) : [];
    if (baseTags.length > 0) return baseTags;
  }
  return tags;
}

// The text of a link is its target, or a link and its text, like `Other | the other` or `https://vuesho.dev the docs`.
function writeLink(_: string, kind: string, text: string): string {
  const source = text.trim();
  const end = source.search(/[\s|]/);
  const target = end === -1 ? source : source.slice(0, end);
  const label = (end === -1 ? "" : source.slice(end)).trim().replace(/^\|\s*/, "");

  const shown = label || target;
  const written = kind === "linkcode" ? md.code(shown) : shown;
  return URL_TARGET.test(target) ? `[${written}](${target})` : written;
}
