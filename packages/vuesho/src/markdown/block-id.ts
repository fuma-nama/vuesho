import { createHash } from "node:crypto";
import Slugger from "github-slugger";
import type { MarkdownIt, Token } from "markdown-it";
import { toText, toTextParts } from "./headings";
import { flattenTree, buildTree } from "./token-tree";
import type { ElementMeta } from "./vue-elements";
import { isFlowParagraph } from "./syntax";

/** The options of `blockId`. */
interface BlockIdOptions {
  /** A block's ID from its text, which is then slugified and made unique. @defaultValue a sha256 of the text */
  generateId?: (block: { token: Token; text: string }) => string;
  /** `true` gives a token an ID, `false` looks inside it, and `"skip"` skips it and its content. */
  shouldGenerate?: (token: Token) => boolean | "skip";
  /** The value of `data-block`, or `null` for none. @defaultValue "default" */
  addDataAttribute?: string | null;
}

/**
 * Gives each paragraph and list item an id from its text and `data-block`, with the ids of `remarkBlockId` of Fumadocs.
 * A plugin of markdown-it for `markdownItPlugins`.
 */
export function blockId(
  md: MarkdownIt,
  {
    generateId,
    shouldGenerate = (token) => {
      switch (token.type) {
        // Fumadocs skips the elements of MDX, and looks into the step of a `[step]` heading, a plain node there.
        case "vue_open":
          return (token.meta as ElementMeta).generated ? false : "skip";
        // MDX reads a line of only elements as an element rather than a paragraph.
        case "paragraph_open":
          return isFlowParagraph(token) ? "skip" : true;
        case "list_item_open":
        case "image":
          return true;
        default:
          return false;
      }
    },
    addDataAttribute = "default",
  }: BlockIdOptions = {},
): void {
  // After the include, so the blocks of included files get ids too.
  md.core.ruler.push("block_id", (state) => {
    const slugger = new Slugger();

    // The nodes left, the next last, without recursion, since elements nest deeper than a call stack.
    const left = buildTree(state.tokens).reverse();

    while (left.length > 0) {
      const node = left.pop()!;
      const { token } = node;
      const resolved =
        token.type === "inline" || token.attrGet("id") ? false : shouldGenerate(token);
      if (resolved === "skip") continue;

      // The text Fumadocs hashes, so the ids match.
      const text = resolved ? toText(toTextParts(flattenTree([node]))).trim() : "";
      if (text) {
        // The hidden paragraph of an item of a tight list takes an id too, as in Fumadocs, whose HTML drops it.
        const id = generateId
          ? generateId({ token, text })
          : createHash("sha256").update(text).digest("base64url");

        token.attrSet("id", slugger.slug(id));
        if (addDataAttribute) token.attrSet("data-block", addDataAttribute);
      }

      for (let i = node.children.length - 1; i >= 0; i--) left.push(node.children[i]!);
    }
  });
}
