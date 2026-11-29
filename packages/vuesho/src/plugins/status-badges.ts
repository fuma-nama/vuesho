import { Fragment, h, isVNode, type VNode } from "vue";
import type { StandardSchemaV1 } from "../content/schema";
import type { AppShape, Plugin } from "../site/plugin";
import type { PageTree, Renderable } from "../site/types";

export interface Item extends PageTree.Item {
  /** Status badge to display in the sidebar (e.g., "new", "beta", "deprecated", "experimental"). */
  status?: string;
}

export interface Folder extends Omit<PageTree.Folder, "children" | "index"> {
  index?: Item;
  children: Node[];
}

export type Separator = PageTree.Separator;

export type Node = Item | Folder | Separator;

/** The `status` field of the frontmatter, declared as any plugin declares a field. */
const statusField: StandardSchemaV1<unknown, string> = {
  "~standard": {
    version: 1,
    vendor: "vuesho",
    validate: (value) =>
      typeof value === "string" ? { value } : { issues: [{ message: "expected a string" }] },
    jsonSchema: { input: () => ({ type: "string" }), output: () => ({ type: "string" }) },
  },
};

function toChild(node: Renderable): string | VNode {
  return typeof node === "string" || isVNode(node) ? node : h(node);
}

/**
 * Declares the `status` field of the frontmatter, and adds it to the page tree item of its page, rendered with
 * `renderBadge`.
 *
 * @example
 * ```ts
 * import { createSite } from "vuesho/config";
 * import { statusBadgesPlugin } from "vuesho/status-badges";
 * import { h } from "vue";
 *
 * export default createSite(docs.toSource()).plugins(
 *   statusBadgesPlugin({
 *     renderBadge: (status) => h("span", status),
 *   }),
 * );
 * ```
 */
export function statusBadgesPlugin(
  options: {
    renderBadge?: (status: string) => Renderable;
  } = {},
): Plugin<AppShape, { frontmatter: { status?: string } }> {
  const { renderBadge = (status) => h("span", { "data-status": status }, status) } = options;

  return {
    name: "status-badges",
    frontmatter: { status: statusField },
    transformPageTree: {
      file(node, filePath) {
        if (!filePath) return node;

        const file = this.storage.read(filePath);
        if (
          file?.format === "page" &&
          "status" in file.data &&
          typeof file.data.status === "string"
        ) {
          const status = file.data.status;

          node.name = h(Fragment, [toChild(node.name), toChild(renderBadge(status))]);
          (node as Item).status = status;
        }

        return node;
      },
    },
  };
}
