import type { Element, ElementContent, Root } from "hast";
import markdownIt, { type MarkdownIt, type Token } from "markdown-it";
import { defineComponent, type PropType, type SlotsType, type VNode, type VNodeChild } from "vue";
import type { MarkdownOptions } from "vuesho/markdown";
import { type Components, toVNodes } from "./hast";

// A port of `fumadocs-core/content/md`, on markdown-it instead of remark. It renders as the app renders, on the server
// and in the browser, so it has no async form. HTML stays text, as markdown-it's default gives it.

export interface MarkdownRendererOptions {
  /** Plugins of markdown-it, like `gfm` of `vuesho/markdown/gfm`. */
  markdownItPlugins?: MarkdownOptions["markdownItPlugins"];
}

export interface MarkdownProps {
  components?: Partial<Components>;
}

const element = (tagName: string, properties: Element["properties"] = {}): Element => ({
  type: "element",
  tagName,
  properties,
  children: [],
});

/** What `markdown-it-footnote` writes in the meta of a reference and of a link back. */
interface FootnoteMeta {
  /** The number of the note, from 0, in the order of the first references. */
  id: number;
  /** The index of the reference among those of its note, from 0. */
  subId?: number;
  label: string;
}

/** The id of a note and of a reference to it, as remark-gfm gives them. */
function footnoteIds(token: Token) {
  const { id, subId = 0, label } = token.meta as unknown as FootnoteMeta;
  const name = encodeURIComponent(label.toLowerCase());
  const suffix = subId > 0 ? `-${subId + 1}` : "";
  return { name, number: id + 1, subId, ref: name + suffix, reference: `${id + 1}${suffix}` };
}

/**
 * The tree of HTML of the tokens, as `remark-rehype` writes it, with the footnotes of `markdown-it-footnote` as
 * remark-gfm writes them, in English. A code block is a `pre` with its `lang` and `code`, which a component renders.
 */
function toTree(tokens: Token[]): Root {
  const root: Root = { type: "root", children: [] };
  const stack: (Root | Element)[] = [root];
  const add = (node: ElementContent) => stack.at(-1)!.children.push(node);
  const text = (value: string) => add({ type: "text", value });
  const open = (node: Element) => {
    add(node);
    stack.push(node);
  };
  function walk(list: Token[]) {
    for (const token of list) {
      if (token.type === "inline") walk(token.children ?? []);
      else if (token.type === "text") text(token.content);
      else if (token.type === "softbreak") text("\n");
      else if (token.type === "hardbreak") add(element("br"));
      else if (token.type === "hr") add(element("hr"));
      else if (token.type === "code_inline") {
        const code = element("code");
        code.children.push({ type: "text", value: token.content });
        add(code);
      } else if (token.type === "fence" || token.type === "code_block") {
        const lang = token.info.trim().split(/\s+/)[0] || "text";
        add(element("pre", { lang, code: token.content.trimEnd() }));
      } else if (token.type === "image") {
        add(element("img", { ...Object.fromEntries(token.attrs ?? []), alt: token.content }));
      } else if (token.type === "task_checkbox") {
        const { checked } = token.meta as { checked: boolean };
        add(element("input", { type: "checkbox", checked, disabled: true }));
        text(" ");
      } else if (token.type === "footnote_block_open") {
        const ol = element("ol");
        const h2 = element("h2", { class: "sr-only", id: "footnote-label" });
        h2.children.push({ type: "text", value: "Footnotes" });
        const section = element("section", { "data-footnotes": "", class: "footnotes" });
        section.children.push(h2, ol);
        add(section);
        stack.push(ol);
      } else if (token.type === "footnote_open") {
        open(element("li", { id: `user-content-fn-${footnoteIds(token).name}` }));
      } else if (token.type === "footnote_ref") {
        const { name, ref, number } = footnoteIds(token);
        const link = element("a", {
          href: `#user-content-fn-${name}`,
          id: `user-content-fnref-${ref}`,
          "data-footnote-ref": "",
          "aria-describedby": "footnote-label",
        });
        link.children.push({ type: "text", value: String(number) });
        const sup = element("sup");
        sup.children.push(link);
        add(sup);
      } else if (token.type === "footnote_anchor") {
        const { ref, subId, reference } = footnoteIds(token);
        const link = element("a", {
          href: `#user-content-fnref-${ref}`,
          "data-footnote-backref": "",
          "aria-label": `Back to reference ${reference}`,
          class: "data-footnote-backref",
        });
        link.children.push({ type: "text", value: "↩" });
        if (subId > 0) {
          const sup = element("sup");
          sup.children.push({ type: "text", value: String(subId + 1) });
          link.children.push(sup);
        }
        text(" ");
        add(link);
      } else if (token.hidden) {
        // A paragraph of a tight list renders without `<p>`.
      } else if (token.nesting === 1) {
        open(element(token.tag, Object.fromEntries(token.attrs ?? [])));
      } else if (token.nesting === -1) stack.pop();
    }
  }
  walk(tokens);
  return root;
}

/** The text of the default slot. */
const textOf = (nodes: VNode[] | undefined): string =>
  (nodes ?? []).map((node) => (typeof node.children === "string" ? node.children : "")).join("");

export function createMarkdownRenderer({ markdownItPlugins = [] }: MarkdownRendererOptions = {}) {
  let md: MarkdownIt | undefined;
  const parser = () => {
    if (md) return md;
    md = markdownIt({ linkify: true });
    for (const plugin of markdownItPlugins) {
      if (Array.isArray(plugin)) md.use(...plugin);
      else md.use(plugin);
    }
    return md;
  };

  /** Renders the Markdown of its default slot. */
  const Markdown = defineComponent({
    name: "Markdown",
    props: { components: Object as PropType<MarkdownProps["components"]> },
    slots: Object as SlotsType<{ default: () => VNodeChild }>,
    setup(props, { slots }) {
      return () =>
        toVNodes(toTree(parser().parse(textOf(slots.default?.() as VNode[]), {})), {
          components: props.components,
        });
    },
  });
  return { Markdown };
}
