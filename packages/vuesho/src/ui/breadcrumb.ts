// A port of `fumadocs-core/breadcrumb`.
import type { Renderable } from "vuesho/client";
import type { Folder, Node, Root } from "vuesho/page-tree";

export interface BreadcrumbItem {
  name: Renderable;
  url?: string;
}

export interface BreadcrumbOptions {
  /**
   * Include the root folders in the breadcrumb items array.
   *
   * @defaultValue false
   */
  includeRoot?:
    | boolean
    | {
        /** The URL of the root. */
        url: string;
      };

  /**
   * Includes the page itself in the breadcrumb items.
   *
   * @defaultValue false
   */
  includePage?: boolean;

  /**
   * Counts a separator as an item.
   *
   * @defaultValue false
   */
  includeSeparator?: boolean;
}

export function getBreadcrumbItems(
  url: string,
  tree: Root | Folder,
  options: BreadcrumbOptions = {},
): BreadcrumbItem[] {
  return getBreadcrumbItemsFromPath(tree, searchPath(tree.children, url) ?? [], options);
}

export function getBreadcrumbItemsFromPath(
  tree: Root | Folder,
  path: Node[],
  options: BreadcrumbOptions,
): BreadcrumbItem[] {
  const { includePage = false, includeSeparator = false, includeRoot = false } = options;
  let items: BreadcrumbItem[] = [];
  for (let i = 0; i < path.length; i++) {
    const item = path[i]!;

    switch (item.type) {
      case "page":
        if (includePage) {
          items.push({
            name: item.name,
            url: item.url,
          });
        }
        break;
      case "folder":
        if (item.root) {
          items = [];
          if (includeRoot) {
            items.push({
              name: tree.name,
              url: typeof includeRoot === "object" ? includeRoot.url : item.index?.url,
            });
          }
          break;
        }

        if (i === path.length - 1 || item.index !== path[i + 1]) {
          items.push({
            name: item.name,
            url: item.index?.url,
          });
        }
        break;
      case "separator":
        if (item.name && includeSeparator) {
          items.push({
            name: item.name,
          });
        }
        break;
    }
  }

  return items;
}

const pathsOf = new WeakMap<Node[], Map<string, Node[]>>();

/**
 * Searches the path to a node in the tree by its URL. It returns `null` when the page doesn't exist.
 *
 * @returns The path from the root to the target node
 * @internal The sidebar's tree context uses it.
 */
export function searchPath(nodes: Node[], url: string): Node[] | null {
  let paths = pathsOf.get(nodes);
  if (!paths) {
    paths = new Map();
    indexPaths(nodes, [], paths);
    pathsOf.set(nodes, paths);
  }

  return paths.get(normalizeUrl(url)) ?? null;
}

function indexPaths(nodes: Node[], parents: Node[], out: Map<string, Node[]>) {
  let separator: Node | undefined;

  for (const node of nodes) {
    const path = parents.concat(separator ?? [], node);

    if (node.type === "separator") {
      separator = node;
    } else if (node.type === "folder") {
      indexPaths(node.index ? [node.index, ...node.children] : node.children, path, out);
    } else if (!out.has(node.url)) {
      out.set(node.url, path);
    }
  }
}

function normalizeUrl(url: string) {
  if (url.startsWith("http://") || url.startsWith("https://")) return url;

  if (!url.startsWith("/")) url = "/" + url;
  if (url.length > 1 && url.endsWith("/")) url = url.slice(0, -1);
  return url;
}
