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

/**
 * Steps, after `groupSteps()` of Fumadocs (`packages/shared/steps.ts`): consecutive headings with `[step]` at one depth,
 * each with its content until the next step, and a heading at that depth or above that isn't a step ends the list. A
 * step in a branch of `v-if` belongs to the list around it, and is numbered among the steps that render.
 */
export function steps(md: MarkdownIt): void {
  // After the include, so the steps of included files join the lists of the page, and after the ids of headings, so an
  // id keeps `[step]` as in Fumadocs, whose `remarkHeading` runs before `remarkSteps`. Before the footnotes are written
  // after the content.
  md.core.ruler.after("vue_heading_ids", "vue_steps", (state) => {
    /** The headings that are steps, which the walk meets again inside their steps. */
    const done = new Set<Token>();
    let lists = 0;
    const grouped = groupTree(buildTree(state.tokens), (children) =>
      groupLists<Token>(
        children,
        (node, first, when) => {
          if (node.token.type !== "heading_open" || done.has(node.token)) return;
          // A heading in a branch is content of the list around it, which `markdown.md` documents: a step in a
          // branch belongs to the list, so a branch never ends it.
          const ends = when.length === 0 ? false : undefined;
          if (first && getDepth(node.token) !== getDepth(first.token))
            return getDepth(node.token) < getDepth(first.token) ? ends : undefined;

          const last = node.children[0]?.token.children?.at(-1);
          return last?.type === "text" && last.content.includes(STEP) ? last : ends;
        },
        (nodes, items) => {
          const list = lists++;

          for (const { node, data: text } of items) {
            const at = text.content.indexOf(STEP);

            text.content =
              text.content.slice(0, at).trimEnd() + text.content.slice(at + STEP.length);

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

              // The headings of this list are the ones done among the nodes: those of the lists before it are inside
              // their steps.
              if (done.has(node.token)) {
                wrapped++;
                current = [node];
                out.push(createElementNode(state, node.token, "Step", {}, current));
              } else if (wrapped > before) {
                // A branch with steps isn't in a step.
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
