import type { MarkdownIt, Token } from "markdown-it";
import { getDepth, numberInToc } from "./headings";
import {
  createElementNode,
  flattenTree,
  groupLists,
  groupTree,
  isBranch,
  buildTree,
  type Node,
} from "./token-tree";

const STEP = "[step]";
const NUMBERED = /^\d+\.\s/;

const isStep = (open: Token) => (open.meta as { step?: boolean } | null)?.step === true;

/**
 * Steps, after `groupSteps()` of Fumadocs (`packages/shared/steps.ts`): consecutive headings with `[step]` at one depth,
 * or that start with a number like `1. Title`, each with its content until the next step, and a heading at that depth
 * or above that isn't a step ends the list. A step in a branch of `v-if` belongs to the list around it, and is numbered
 * among the steps that render.
 */
export function steps(md: MarkdownIt): void {
  // Right after `inline`, as `stepHook` of Fumadocs is a heading hook, so an id and a search record leave out the syntax
  // of the step. A plugin's rules come after the include's, so this rule reads each included file before the include.
  md.core.ruler.after("inline", "vue_step_headings", ({ tokens }) => {
    for (const [index, open] of tokens.entries()) {
      if (open.type !== "heading_open") continue;

      const children = tokens[index + 1]!.children ?? [];
      const first = children[0];
      const last = children.at(-1);
      const number = first?.type === "text" ? NUMBERED.exec(first.content) : null;

      if (number) {
        first!.content = first!.content.slice(number[0].length);
      } else if (last?.type === "text" && last.content.includes(STEP)) {
        const at = last.content.indexOf(STEP);
        last.content = last.content.slice(0, at).trimEnd() + last.content.slice(at + STEP.length);
      } else {
        continue;
      }

      open.meta ??= {};
      (open.meta as { step?: boolean }).step = true;
    }
  });

  // After the include, so the steps of included files join the lists of the page. Before the footnotes are written
  // after the content.
  md.core.ruler.after("vue_heading_ids", "vue_steps", (state) => {
    const done = new Set<Token>();
    let lists = 0;
    const grouped = groupTree(buildTree(state.tokens), (children) =>
      groupLists<Node>(
        children,
        (node, first, when) => {
          if (node.token.type !== "heading_open" || done.has(node.token)) return;
          const ends = when.length === 0 ? false : undefined;
          if (first && getDepth(node.token) !== getDepth(first.token)) {
            return getDepth(node.token) < getDepth(first.token) ? ends : undefined;
          }

          return isStep(node.token) ? node : ends;
        },
        (nodes, items) => {
          const list = lists++;

          for (const { node } of items) {
            done.add(node.token);
            numberInToc(node.token, "_step", list);
          }

          let wrapped = 0;
          const wrap = (siblings: Node[]): Node[] => {
            const out: Node[] = [];
            let current: Node[] | undefined;
            for (const node of siblings) {
              const before = wrapped;
              const inner = isBranch(node) ? wrap(node.children) : undefined;

              if (done.has(node.token)) {
                wrapped++;
                current = [node];
                out.push(createElementNode(state, node.token, "Step", {}, current));
              } else if (wrapped > before) {
                current = undefined;
                node.children = inner!;
                out.push(node);
              } else if (current) current.push(node);
              else out.push(node);
            }

            return out;
          };

          return [createElementNode(state, nodes[0]!.token, "Steps", {}, wrap(nodes))];
        },
      ),
    );
    state.tokens = flattenTree(grouped);
  });
}
