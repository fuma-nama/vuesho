import type * as TS from "typescript";
import { md } from "vuesho/client";

/** An inline link of a doc comment, from its `{@link`, `{@linkcode` or `{@linkplain` to its `}`. */
interface InlineLink {
  code: boolean;
  /** The declaration it names, when TypeScript resolves one. */
  name?: string;
  text: string;
}

// The target of a link to another site, which TypeScript leaves in the text of the link.
const URL_TARGET = /^[a-z][\w+.-]*:\/\//i;

/**
 * The Markdown of a doc comment or of the text of a tag, from its parts that TypeScript gives. `displayPartsToString()`
 * writes an inline link as its source without the space before its text, like `{@link Namethe text}`. Here a `{@link}`
 * or `{@linkplain}` is its text, or what it names, a `{@linkcode}` is that as code, and a link to a URL is a link.
 */
export function toMarkdown(parts: readonly TS.SymbolDisplayPart[] | undefined): string {
  let out = "";
  let link: InlineLink | undefined;

  for (const { kind, text } of parts ?? []) {
    if (kind === "link" && text.startsWith("{@")) {
      link = { code: text.startsWith("{@linkcode"), text: "" };
    } else if (kind === "link" && link) {
      out += writeLink(link);
      link = undefined;
    } else if (!link) {
      out += text;
    } else if (kind === "linkName") {
      link.name = text;
    } else {
      link.text += text;
    }
  }

  return out;
}

function writeLink({ code, name, text }: InlineLink): string {
  let target = name;
  let label = text.trim();

  // Without a declaration it names, like a URL or a name that doesn't resolve, the target leads the text.
  if (target === undefined) {
    const space = label.search(/\s/);
    target = space === -1 ? label : label.slice(0, space);
    label = space === -1 ? "" : label.slice(space).trim();
  }

  const shown = label || target;
  const written = code ? md.code(shown) : shown;
  return URL_TARGET.test(target) ? `[${written}](${target})` : written;
}
