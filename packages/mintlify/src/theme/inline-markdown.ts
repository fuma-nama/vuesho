import { h, type VNodeChild } from "vue";
import { Link } from "vuesho/client";

/** A link, bold or italic text, or code, each in a group of its own. */
const INLINE_MARKDOWN =
  /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|`([^`]+)`/g;

/**
 * The inline Markdown that Mintlify takes in `banner.content` and `errors.404.description`: links, bold, italic and
 * code, from `@fumapress/mintlify`.
 */
export function renderInlineMarkdown(content: string): VNodeChild[] {
  const nodes: VNodeChild[] = [];
  let last = 0;
  for (const match of content.matchAll(INLINE_MARKDOWN)) {
    if (match.index > last) nodes.push(content.slice(last, match.index));

    const [, linkText, linkHref, bold, boldAlt, italic, italicAlt, code] = match;
    if (linkText !== undefined && linkHref !== undefined) {
      nodes.push(h(Link, { href: linkHref }, () => renderInlineMarkdown(linkText)));
    } else if (bold !== undefined || boldAlt !== undefined) {
      nodes.push(h("b", renderInlineMarkdown((bold ?? boldAlt)!)));
    } else if (italic !== undefined || italicAlt !== undefined) {
      nodes.push(h("i", renderInlineMarkdown((italic ?? italicAlt)!)));
    } else if (code !== undefined) {
      nodes.push(h("code", code));
    }
    last = match.index + match[0].length;
  }

  if (last < content.length) nodes.push(content.slice(last));
  return nodes;
}
