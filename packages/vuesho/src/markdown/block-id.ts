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
        case "vue_open":
          return (token.meta as ElementMeta).generated ? false : "skip";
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
  md.core.ruler.push("block_id", (state) => {
    const slugger = new Slugger();

    const left = buildTree(state.tokens).reverse();

    while (left.length > 0) {
      const node = left.pop()!;
      const { token } = node;
      const resolved =
        token.type === "inline" || token.attrGet("id") ? false : shouldGenerate(token);
      if (resolved === "skip") continue;

      const text = resolved ? toText(toTextParts(flattenTree([node]))).trim() : "";
      if (text) {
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
