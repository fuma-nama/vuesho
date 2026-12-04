// An ambient declaration can't be imported, so it is referenced, for every program that checks this module, like
// the content packages, which reach it through `vuesho/markdown`.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./markdown-it-container.d.ts" />
import type { MarkdownIt, StateCore } from "markdown-it";
import container from "markdown-it-container";
import { createVueElement } from "./vue-elements";

// The types of `remarkDirectiveAdmonition` of Fumadocs, and those of GitHub's alerts, by the `type` of their callout.
const TYPES = new Map([
  ["note", "info"],
  ["tip", "info"],
  ["info", "info"],
  ["important", "info"],
  ["warn", "warning"],
  ["warning", "warning"],
  ["danger", "error"],
  ["caution", "error"],
  ["success", "success"],
]);

// After the colons: `tip Title` of VitePress, or `tip[Title]` of a directive.
const CONTAINER = /^([a-z]+)(?:\[(.*)\]|\s+(.*))?$/i;
const ALERT = /^\[!([a-z]+)\][ \t]*(?:\n|$)/i;

function readContainer(params: string): { name: string; title?: string } | undefined {
  const match = CONTAINER.exec(params.trim());
  if (!match) return;

  const name = match[1]!.toLowerCase();
  if (name !== "details" && !TYPES.has(name)) return;

  return { name, title: (match[2] ?? match[3])?.trim() || undefined };
}

/** A container is a callout, or `<details>`, with its title as Markdown in the slot `title` or in `<summary>`. */
function replaceContainers(state: StateCore): void {
  const tags: string[] = [];

  state.tokens = state.tokens.flatMap((token) => {
    if (token.type === "container_admonition_close") {
      return createVueElement(state, tags.pop()!, {}, -1, token);
    }
    if (token.type !== "container_admonition_open") return token;

    const { name, title } = readContainer(token.info)!;
    const details = name === "details";
    const tag = details ? "details" : "Callout";
    tags.push(tag);

    const open = createVueElement(state, tag, details ? {} : { type: TYPES.get(name)! }, 1, token);
    if (!title && !details) return open;

    const titleTag = details ? "summary" : "template";
    const titleAttributes: Record<string, null> = details ? {} : { "#title": null };
    const inline = new state.Token("inline", "", 0);
    inline.content = title ?? "Details";
    inline.map = token.map;
    inline.children = [];

    return [
      open,
      createVueElement(state, titleTag, titleAttributes, 1, token),
      inline,
      createVueElement(state, titleTag, {}, -1, token),
    ];
  });
}

/** A quote that starts with `[!NOTE]` on its own line, as GitHub writes an alert, is a callout of its type. */
function replaceAlerts(state: StateCore): void {
  const { tokens } = state;
  // Whether each open quote is a callout.
  const callouts: boolean[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.type === "blockquote_close") {
      if (callouts.pop()) tokens[i] = createVueElement(state, "Callout", {}, -1, token);
      continue;
    }
    if (token.type !== "blockquote_open") continue;

    const inline = tokens[i + 1]?.type === "paragraph_open" ? tokens[i + 2] : undefined;
    const type = inline && TYPES.get(ALERT.exec(inline.content)?.[1]?.toLowerCase() ?? "");
    callouts.push(!!type);
    if (!type) continue;

    const callout = createVueElement(state, "Callout", { type }, 1, token);

    // The marker is a line of its own, so the text of the alert starts after its line break, which is a hard break
    // when the marker has two spaces after it.
    const children = inline.children!;
    const lineBreak = children.findIndex(
      (child) => child.type === "softbreak" || child.type === "hardbreak",
    );
    if (lineBreak === -1) {
      tokens.splice(i, 4, callout);
    } else {
      children.splice(0, lineBreak + 1);
      tokens[i] = callout;
    }
  }
}

/**
 * The containers of VitePress, `::: tip Title`, and the directives of `remarkDirectiveAdmonition` of Fumadocs,
 * `:::tip[Title]`, as `<Callout>`, and `::: details Title` as `<details>`. A quote that is a GitHub alert, `> [!NOTE]`,
 * is a `<Callout>` too.
 */
export function admonitions(md: MarkdownIt): void {
  md.use(container, "admonition", { validate: (params: string) => !!readContainer(params) });
  // Before the inline rules, which parse the titles.
  md.core.ruler.after("block", "admonitions", replaceContainers);
  // After the inline rules, which give the marker of an alert as text.
  md.core.ruler.after("inline", "alerts", replaceAlerts);
}
