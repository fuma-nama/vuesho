// An ambient declaration can't be imported.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./markdown-it-container.d.ts" />
import type { MarkdownIt, StateCore } from "markdown-it";
import container from "markdown-it-container";
import { createVueElement } from "./vue-elements";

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

const CONTAINER = /^(?<name>[a-z]+)(?:\[(?<bracketTitle>.*)\]|\s+(?<spacedTitle>.*))?$/i;
const ALERT = /^\[!([a-z]+)\][ \t]*(?:\n|$)/i;

function readContainer(params: string): { name: string; title?: string } | undefined {
  const groups = CONTAINER.exec(params.trim())?.groups;
  if (!groups) return;

  const name = groups.name!.toLowerCase();
  if (name !== "details" && !TYPES.has(name)) return;

  return { name, title: (groups.bracketTitle ?? groups.spacedTitle)?.trim() || undefined };
}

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

function replaceAlerts(state: StateCore): void {
  const { tokens } = state;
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

export function admonitions(md: MarkdownIt): void {
  md.use(container, "admonition", { validate: (params: string) => !!readContainer(params) });
  md.core.ruler.after("block", "admonitions", replaceContainers);
  md.core.ruler.after("inline", "alerts", replaceAlerts);
}
