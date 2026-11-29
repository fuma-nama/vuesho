import { Fragment, h, type VNode } from "vue";
import { flattenTree, type Folder, type Item, type Node, type Root } from "vuesho/page-tree";
import type {
  MintlifyAnchor,
  MintlifyDropdown,
  MintlifyGroup,
  MintlifyLanguage,
  MintlifyMenuItem,
  MintlifyNavEntry,
  MintlifyNavigation,
  MintlifyProduct,
  MintlifyTab,
} from "./docs-json";
import { renderMintlifyIcon } from "./icons";

/** The parts of the navigation that hold pages: the navigation, a language, a version, a tab and the like. */
type Container = Partial<
  Pick<
    MintlifyNavigation,
    | "pages"
    | "groups"
    | "tabs"
    | "anchors"
    | "dropdowns"
    | "products"
    | "menu"
    | "languages"
    | "versions"
  >
>;

/** A part of the navigation with a name, which is a folder of the sidebar, or a link with `href`. */
type Section = MintlifyMenuItem | MintlifyTab | MintlifyAnchor | MintlifyDropdown | MintlifyProduct;

/** A path of the navigation as a path of the content, without the leading `/`, its extension and the docs folder. */
function normalizeMintPath(path: string): string {
  return path
    .replace(/^\//, "")
    .replace(/^content\/(?:docs\/)?/, "")
    .replace(/^docs\//, "")
    .replace(/\.mdx?$/, "");
}

/** The pages of a page tree by the path of their file, without its extension. */
export function createPageIndex(root: Root): Map<string, Item> {
  const index = new Map<string, Item>();
  for (const item of flattenTree(root.children)) {
    if (typeof item.$ref !== "string") continue;
    const key = normalizeMintPath(item.$ref);
    if (!index.has(key)) index.set(key, item);
  }

  return index;
}

interface BuildOptions {
  /** The folder of the page tree that holds the pages of the project, like `docs`. */
  docsDir: string;
  /** The language of `docs.json` whose navigation the tree shows, if it has languages. */
  language: MintlifyLanguage | undefined;
}

/** A name with the `tag` of its group or version after it, as a badge. */
function addTagBadge(name: string, tag: string | undefined): string | VNode {
  if (!tag) return name;
  return h(Fragment, [
    name,
    h(
      "span",
      {
        style: {
          marginInlineStart: "0.5rem",
          borderRadius: "9999px",
          backgroundColor: "color-mix(in srgb, var(--color-fd-primary) 10%, transparent)",
          color: "var(--color-fd-primary)",
          padding: "0.125rem 0.5rem",
          fontSize: "0.75em",
          fontWeight: 500,
        },
      },
      tag,
    ),
  ]);
}

/**
 * Builds the children of the root of a page tree from `navigation` of `docs.json`. A path of the navigation is the
 * path of a file of the content, from `docsDir`. A path that matches no page is left out with a warning.
 */
export function buildPageTree(
  navigation: MintlifyNavigation,
  pages: Map<string, Item>,
  { docsDir, language }: BuildOptions,
): Node[] {
  let id = 0;
  const createId = (kind: string) => `mintlify:${kind}:${++id}`;
  const warned = new Set<string>();
  const code = language?.language;
  // The navigation of a language names its pages with the folder of the language, like `cn/index`, which the files of
  // a language in a folder of their own don't have in the page tree.
  const findPage = (path: string) => {
    const normalized = normalizeMintPath(path);
    const own = code && normalized.startsWith(`${code}/`) && normalized.slice(code.length + 1);
    for (const key of own ? [normalized, own] : [normalized]) {
      const page = pages.get(docsDir ? `${docsDir}/${key}` : key) ?? pages.get(key);
      if (page) return page;
    }
  };

  // A part of the navigation can be built twice, like the sections of `global` in each version, so a path warns once.
  const missing = new Set<string>();
  function createEntryNode(item: MintlifyNavEntry): Node | undefined {
    if (typeof item !== "string") return createGroupFolder(item);

    const page = findPage(item);
    if (page) return page;
    if (/^https?:\/\//.test(item)) return createExternalLink(item, item);

    if (missing.has(item)) return;
    missing.add(item);
    console.warn(`[Vuesho] The page "${item}" of the navigation of docs.json matches no page.`);
  }

  function createExternalLink(name: string | VNode, url: string, icon?: VNode): Item {
    return { $id: createId("external"), type: "page", name, url, external: true, icon };
  }

  function createGroupFolder(group: MintlifyGroup): Folder | undefined {
    if (group.hidden) return;

    const children: Node[] = [];
    for (const item of group.pages ?? []) {
      const node = createEntryNode(item);
      if (node) children.push(node);
    }
    if (children.length === 0 && !group.root) return;

    const folder: Folder = {
      $id: createId("group"),
      type: "folder",
      name: addTagBadge(group.group, group.tag),
      icon: renderMintlifyIcon(group.icon, warned),
      defaultOpen: group.expanded,
      children,
      $ref: { folder: normalizeMintPath(group.root ?? group.group) },
    };
    const index = group.root ? findPage(group.root) : undefined;
    if (index) folder.index = index;

    return folder;
  }

  function createSectionNode(name: string, item: Section): Node | undefined {
    if (item.hidden) return;

    const icon = renderMintlifyIcon(item.icon, warned);
    if (item.href) return createExternalLink(name, item.href, icon);

    const children = createChildren(item);
    if (children.length === 0) return;

    return {
      $id: createId("section"),
      type: "folder",
      name,
      icon,
      children,
      $ref: { folder: name.toLowerCase().replace(/\s+/g, "-") },
    };
  }

  function createChildren(container: Container): Node[] {
    const nodes: Node[] = [];
    const add = (node: Node | undefined) => {
      if (node) nodes.push(node);
    };

    for (const item of container.pages ?? []) add(createEntryNode(item));
    for (const group of container.groups ?? []) add(createGroupFolder(group));
    for (const item of container.menu ?? []) add(createSectionNode(item.item, item));
    for (const tab of container.tabs ?? []) add(createSectionNode(tab.tab, tab));
    for (const anchor of container.anchors ?? []) add(createSectionNode(anchor.anchor, anchor));
    for (const dropdown of container.dropdowns ?? [])
      add(createSectionNode(dropdown.dropdown, dropdown));
    for (const product of container.products ?? []) {
      add(createSectionNode(product.name ?? product.product, product));
    }

    return nodes;
  }

  // The tabs, anchors, dropdowns and products of `global` lead the navigation of every language and version, each a
  // tree of nodes of its own.
  const createGlobalNodes = () => {
    const { tabs, anchors, dropdowns, products } = navigation.global ?? {};
    return createChildren({ tabs, anchors, dropdowns, products });
  };

  // A language with `href` links to another site.
  const container: Container = language && !language.href ? language : navigation;
  if (!container.versions?.length) return [...createGlobalNodes(), ...createChildren(container)];

  const folders: Folder[] = [];
  for (const version of container.versions) {
    if (version.hidden) continue;

    const children = createChildren(version);
    if (children.length === 0) continue;

    folders.push({
      $id: createId("version"),
      type: "folder",
      name: addTagBadge(version.version, version.tag),
      root: true,
      defaultOpen: version.default,
      children: [...createGlobalNodes(), ...children],
      $ref: {
        folder: version.version
          .trim()
          .toLowerCase()
          .replace(/[^\w.-]+/g, "-"),
      },
    });
  }

  return folders;
}

/**
 * The path of every page of the navigation, in every language and version, for `seo.indexing: "navigable"`, which
 * keeps the other pages out of search engines.
 */
export function collectNavigablePages(navigation: MintlifyNavigation): Set<string> {
  const pages = new Set<string>();
  const addPages = (items: MintlifyNavEntry[] | undefined) => {
    for (const item of items ?? []) {
      if (typeof item === "string") {
        if (!/^https?:\/\//.test(item)) pages.add(normalizeMintPath(item));
        continue;
      }
      if (item.root) pages.add(normalizeMintPath(item.root));
      addPages(item.pages);
    }
  };
  const walk = (container: Container | undefined) => {
    if (!container) return;

    addPages(container.pages);
    addPages(container.groups);
    for (const list of [
      container.tabs,
      container.anchors,
      container.dropdowns,
      container.products,
      container.menu,
      container.languages,
      container.versions,
    ]) {
      for (const item of list ?? []) walk(item);
    }
  };

  walk(navigation);
  walk(navigation.global);
  return pages;
}

/** Whether a page is one of the `navigable` pages, also under the prefix of a language or a version. */
export function isNavigable(
  navigable: Set<string>,
  page: { slugs: string[]; url: string; path: string },
): boolean {
  if (page.slugs.length === 0) return true;

  for (const candidate of [page.url, page.path]) {
    const path = normalizeMintPath(candidate);
    if (navigable.has(path)) return true;

    // A navigable page under a prefix is the rest of the path after one of its `/`.
    for (let at = path.indexOf("/"); at !== -1; at = path.indexOf("/", at + 1)) {
      if (navigable.has(path.slice(at + 1))) return true;
    }
  }

  return false;
}
