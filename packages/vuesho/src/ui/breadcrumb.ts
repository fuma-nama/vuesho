// A port of `fumadocs-core/breadcrumb`: the breadcrumb of a page in the page tree, which the breadcrumb of a layout
// renders and the search plugin gives each result.
import type { Renderable } from "vuesho/client";
import { findPath, type Folder, type Node, type Root } from "vuesho/page-tree";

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
        if (includePage)
          items.push({
            name: item.name,
            url: item.url,
          });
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
        if (item.name && includeSeparator)
          items.push({
            name: item.name,
          });
        break;
    }
  }

  return items;
}

/**
 * Searches the path to a node in the tree by its URL. It returns `null` when the page doesn't exist.
 *
 * @returns The path from the root to the target node
 * @internal The sidebar's tree context uses it.
 */
export function searchPath(nodes: Node[], url: string): Node[] | null {
  const normalizedUrl = normalizeUrl(url);

  return findPath(nodes, (node) => node.type === "page" && node.url === normalizedUrl);
}

/** Normalizes a URL into the standard form of Fumadocs (`/slug-1/slug-2`), including URLs with trailing slashes. */
function normalizeUrl(url: string) {
  if (url.startsWith("http://") || url.startsWith("https://")) return url;

  if (!url.startsWith("/")) url = "/" + url;
  if (url.length > 1 && url.endsWith("/")) url = url.slice(0, -1);
  return url;
}
