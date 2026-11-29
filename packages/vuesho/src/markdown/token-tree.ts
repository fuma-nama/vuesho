import type { StateCore, Token } from "markdown-it";
import { readIncludeSite, readTag, createVueElement, type ElementOutputs } from "./vue-elements";

// The tree of a page's tokens, and Vue's `v-if` chains on it, which steps and code tabs read, after
// `packages/shared/show.ts` of Fumadocs, whose branch is `<show when>` where Vuesho's is an arm of a chain.

export interface Node {
  token: Token;
  close?: Token;
  children: Node[];
  inline?: Token;
}

export const createElementNode = (
  state: StateCore,
  from: Token,
  name: string,
  attributes: Record<string, string | null>,
  children: Node[],
  outputs?: ElementOutputs,
): Node => ({
  token: outputs
    ? createVueElement(state, name, attributes, 1, from, outputs)
    : createVueElement(state, name, attributes, 1, from),
  close: createVueElement(state, name, {}, -1, from),
  children,
});

/** The nesting of a token in the tree, where the tags of inline elements nest too. */
function readNesting(token: Token): number {
  if (token.type !== "html_inline") return token.nesting;

  switch (readTag(token)?.kind) {
    case "open":
      return 1;
    case "close":
      return -1;
    default:
      return 0;
  }
}

export function buildTree(tokens: readonly Token[], inline?: Token): Node[] {
  const root: Node[] = [];
  const stack: Node[] = [];

  for (const token of tokens) {
    const nesting = readNesting(token);

    if (nesting === -1 && stack.length > 0) {
      stack.pop()!.close = token;
      continue;
    }

    const node: Node = {
      token,
      children: token.type === "inline" ? buildTree(token.children ?? [], token) : [],
    };
    if (inline) node.inline = inline;

    (stack.at(-1)?.children ?? root).push(node);
    if (nesting === 1) stack.push(node);
  }

  return root;
}

/**
 * An inline token keeps its own children. It walks without recursion, since elements nest as deep as a page writes them,
 * deeper than a call stack.
 */
export function flattenTree(
  nodes: readonly Node[],
  replace?: (node: Node) => readonly Token[] | undefined,
): Token[] {
  const out: Token[] = [];
  // The nodes and closing tokens left, the next last.
  const left: (Node | Token)[] = nodes.toReversed();
  while (left.length > 0) {
    const node = left.pop()!;
    if (!("token" in node)) {
      out.push(node);
      continue;
    }

    const replaced = replace?.(node);
    if (replaced) {
      out.push(...replaced);
      continue;
    }

    out.push(node.token);
    if (node.close) left.push(node.close);
    if (node.token.type === "inline") continue;
    for (let i = node.children.length - 1; i >= 0; i--) left.push(node.children[i]!);
  }

  return out;
}

interface Arm {
  directive: "v-if" | "v-else-if" | "v-else";
  condition?: string;
}

function readArm({ token }: Node): Arm | undefined {
  const found = readTag(token)?.attributes.find(({ name }) => /^v-(?:if|else-if|else)$/.test(name));
  if (!found) return;
  const directive = found.name as Arm["directive"];
  if (directive === "v-else" || found.value === null) return { directive };
  return { directive, condition: found.value };
}

/** What Vue skips between the arms of a chain: comments and blank text. */
const isBetweenArms = ({ token }: Node) =>
  readTag(token)?.kind === "comment" ||
  (token.type === "html_block" && token.content.trimStart().startsWith("<!--")) ||
  token.type === "softbreak" ||
  (token.type === "text" && !token.content.trim());

/**
 * A chain goes on across what Vue skips between its arms.
 */
function computeGuards(siblings: readonly Node[]): (string | undefined)[] {
  const guards: (string | undefined)[] = [];
  let failed: string[] | undefined;
  for (const [i, node] of siblings.entries()) {
    const arm = readArm(node);
    if (!arm) {
      if (!isBetweenArms(node)) failed = undefined;
      continue;
    }

    if (arm.directive === "v-if") failed = [];
    // A `v-else` or `v-else-if` outside a chain is none of its arms.
    if (!failed) continue;
    const conditions = failed.map((condition) => `!(${condition})`);
    if (arm.condition !== undefined) conditions.push(`(${arm.condition})`);
    guards[i] = conditions.join(" && ");

    if (arm.directive === "v-else") failed = undefined;
    else if (arm.condition !== undefined) failed.push(arm.condition);
  }

  return guards;
}

/**
 * Visits a node and its descendants in document order, with the conditions of the branches around each, its own
 * included, outermost first. Returning `skip` skips the children of a node.
 */
type Visitor = (node: Node, when: readonly string[]) => "skip" | void;

function walk(node: Node, when: readonly string[], visit: Visitor) {
  if (visit(node, when) === "skip") return;
  const guards = computeGuards(node.children);

  for (const [i, child] of node.children.entries()) {
    const guard = guards[i];
    walk(child, guard ? [...when, guard] : when, visit);
  }
}

/**
 * A `<template>` with `v-if`, `v-else-if` or `v-else`, or the content of an include, whose content belongs to the list
 * around it.
 */
export const isBranch = (node: Node) =>
  readIncludeSite(node.token) !== undefined ||
  (node.token.type === "vue_open" && node.token.info === "template" && readArm(node) !== undefined);

interface ListItem<T> {
  node: Node;
  data: T;
  when: readonly string[];
}

/**
 * Groups the lists among sibling nodes, like steps and the tabs of code blocks, as `groupLists()` of Fumadocs. A branch
 * doesn't break a list: the nodes inside it are nodes of the list around it, unless one of them ends the list. A list
 * has an item outside branches, and a branch groups the lists inside it otherwise. A list that would end between the
 * arms of a chain ends before the chain, so the arms stay siblings, as Vue needs them.
 *
 * @param test - reads a node as an item of the list; `false` ends the list, and the nodes without a result are its
 *   content. `first` is the first item of the list, and `when` the conditions of the branches around the node.
 * @param build - the nodes that replace the nodes of a list.
 * @returns the siblings, or nothing without a list.
 */
export function groupLists<T extends object>(
  children: Node[],
  test: (node: Node, first: Node | undefined, when: readonly string[]) => T | false | void,
  build: (nodes: Node[], items: ListItem<T>[]) => Node[],
): Node[] | undefined {
  const out: Node[] = [];
  const guards = computeGuards(children);
  /** The nodes before it are in `out`. */
  let done = 0;
  let changed = false;
  let branches = false;
  let start = -1;
  let items: ListItem<T>[] = [];
  const before: number[] = [];
  let ends = false;

  const visit: Visitor = (node, when) => {
    if (isBranch(node)) {
      branches = true;
      return;
    }

    const result = ends ? undefined : test(node, items[0]?.node, when);
    if (result) items.push({ node, data: result, when });
    else if (result === false) ends = true;

    return "skip";
  };

  const keep = (end: number) => {
    for (; done < end; done++) {
      const node = children[done]!;
      const inner = isBranch(node) && groupLists(node.children, test, build);
      if (inner) {
        node.children = inner;
        changed = true;
      }

      out.push(node);
    }
  };

  const close = (end: number) => {
    const own = items.slice(0, before[end] ?? items.length);
    if (own.some((item) => item.when.length === 0)) {
      keep(start);
      out.push(...build(children.slice(start, end), own));
      done = end;
      changed = true;
    }

    start = -1;
    items = [];
    before.length = 0;
  };

  for (let i = 0; i < children.length; i++) {
    const count = items.length;
    before[i] = count;
    ends = false;

    const guard = guards[i];
    walk(children[i]!, guard ? [guard] : [], visit);

    if (ends) {
      items.length = count;
      if (start === -1) continue;

      let chain: number | undefined;
      let next = i;
      while (next < children.length && isBetweenArms(children[next]!)) next++;

      if (next < children.length && readArm(children[next]!)?.directive.startsWith("v-else")) {
        for (let k = i - 1; k >= 0; k--) {
          const arm = readArm(children[k]!);
          if (arm?.directive === "v-if") chain = k;
          if (arm?.directive === "v-if" || (!arm && !isBetweenArms(children[k]!))) break;
        }
      }

      if (chain !== undefined && chain >= start) {
        close(chain);
        continue;
      }

      // The node may start another list.
      close(i);
      i--;
      continue;
    }
    if (items.length === count) continue;
    if (start === -1) start = i;
  }

  close(children.length);
  if (!changed && !branches) return;
  keep(children.length);
  if (changed) return out;
}

export function groupTree(
  nodes: Node[],
  group: (children: Node[], parent: Node | undefined) => Node[] | undefined,
  parent?: Node,
): Node[] {
  const out = group(nodes, parent) ?? nodes;
  for (const node of out)
    if (node.token.type !== "inline" && node.children.length > 0)
      node.children = groupTree(node.children, group, isBranch(node) ? parent : node);

  return out;
}
