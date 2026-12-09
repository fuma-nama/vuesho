import * as core from "fumadocs-core/page-tree";
import { VueshoError } from "../site/error";
import type { PageTree } from "../site/types";

export type Root = PageTree.Root;
export type Node = PageTree.Node;
export type Item = PageTree.Item;
export type Folder = PageTree.Folder;

/** The pages in a list of nodes, in sidebar order, with a folder's index page before its children. */
export const flattenTree = core.flattenTree as (nodes: Node[]) => Item[];

/** The nodes from the root to the first node the matcher accepts, or `null`. */
export const findPath = core.findPath as (
  nodes: Node[],
  matcher: (node: Node) => boolean,
  options?: { includeSeparator?: boolean },
) => Node[] | null;

/** The pages before and after the page at `url`, within its root folder unless `separateRoot` is `false`. */
export const findNeighbour = core.findNeighbour as (
  tree: Root,
  url: string,
  options?: { separateRoot?: boolean },
) => { previous?: Item; next?: Item };

/** The tree and its root folders, which the sidebar shows as tabs. */
export const getPageTreeRoots = core.getPageTreeRoots as (tree: Root | Folder) => (Root | Folder)[];

/** The other nodes in the folder of the page at `url`. */
export const findSiblings = core.findSiblings as (
  tree: Root | Record<string, Root>,
  url: string,
) => Node[];

/** The folder of the page at `url`, the tree itself, or none when no page is at `url`. */
export const findParent = core.findParent as (
  from: Root | Folder,
  url: string,
) => Root | Folder | undefined;

const pagesByFile = new WeakMap<Folder, Map<string, Item>>();

/** The page in root folder `to` at the same file path that `page` has in root folder `from`. */
export function findProjection(from: Folder, to: Folder, page: Item): Item | undefined {
  const prefix = from.$ref && `${from.$ref.folder}/`;
  if (!prefix || !to.$ref || !page.$ref?.startsWith(prefix)) return;

  let pages = pagesByFile.get(to);
  if (!pages) {
    pages = new Map();
    for (const item of flattenTree([to])) {
      if (item.$ref && !pages.has(item.$ref)) pages.set(item.$ref, item);
    }

    pagesByFile.set(to, pages);
  }

  return pages.get(`${to.$ref.folder}/${page.$ref.slice(prefix.length)}`);
}

/** Visits every node depth first. The visitor returns `skip`, `break`, or a node that replaces the current one. */
export const visit = core.visit as <R extends Node | Root>(
  root: R,
  visitor: <T extends Node | Root>(node: T, parent?: Root | Folder) => "skip" | "break" | T | void,
) => R;

/** The page tree of the folder at `path` from the content root: `selectTreeRoot(usePageTree().value, "docs")`. */
export function selectTreeRoot(tree: Root, path: string): Root {
  const scoped = scopeToFolder(tree, path);
  if (scoped) return scoped;
  const known = [...walkFolders(tree.children)].flatMap((folder) =>
    folder.$ref ? [`"${folder.$ref.folder}"`] : [],
  );

  throw new VueshoError(
    `The page tree has no folder "${path}": its folders are ${known.join(", ") || "none"}.`,
  );
}

function scopeToFolder(root: Root, path: string): Root | undefined {
  for (const folder of walkFolders(root.children)) {
    if (folder.$ref?.folder !== path) continue;
    return {
      ...root,
      children: folder.index ? [folder.index, ...folder.children] : folder.children,
      fallback: root.fallback && scopeToFolder(root.fallback, path),
    };
  }
}

function* walkFolders(nodes: Node[]): Generator<Folder> {
  for (const node of nodes) {
    if (node.type !== "folder") continue;
    yield node;
    yield* walkFolders(node.children);
  }
}
