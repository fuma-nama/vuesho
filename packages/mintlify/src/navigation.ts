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

type Section = MintlifyMenuItem | MintlifyTab | MintlifyAnchor | MintlifyDropdown | MintlifyProduct;

function normalizeMintPath(path: string): string {
  return path
    .replace(/^\//, "")
    .replace(/^content\/(?:docs\/)?/, "")
    .replace(/^docs\//, "")
    .replace(/\.mdx?$/, "");
}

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
  docsDir: string;
  language: MintlifyLanguage | undefined;
}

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

export function buildPageTree(
  navigation: MintlifyNavigation,
  pages: Map<string, Item>,
  { docsDir, language }: BuildOptions,
): Node[] {
  let id = 0;
  const createId = (kind: string) => `mintlify:${kind}:${++id}`;
  const warned = new Set<string>();
  const code = language?.language;
  const findPage = (path: string) => {
    const normalized = normalizeMintPath(path);
    const withoutLanguageFolder =
      code && normalized.startsWith(`${code}/`) && normalized.slice(code.length + 1);
    for (const key of withoutLanguageFolder ? [normalized, withoutLanguageFolder] : [normalized]) {
      const page = pages.get(docsDir ? `${docsDir}/${key}` : key) ?? pages.get(key);
      if (page) return page;
    }
  };

  const warnedMissing = new Set<string>();
  function createEntryNode(item: MintlifyNavEntry): Node | undefined {
    if (typeof item !== "string") return createGroupFolder(item);

    const page = findPage(item);
    if (page) return page;
    if (/^https?:\/\//.test(item)) return createExternalLink(item, item);

    if (warnedMissing.has(item)) return;
    warnedMissing.add(item);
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
    for (const dropdown of container.dropdowns ?? []) {
      add(createSectionNode(dropdown.dropdown, dropdown));
    }
    for (const product of container.products ?? []) {
      add(createSectionNode(product.name ?? product.product, product));
    }

    return nodes;
  }

  const createGlobalNodes = () => {
    const { tabs, anchors, dropdowns, products } = navigation.global ?? {};
    return createChildren({ tabs, anchors, dropdowns, products });
  };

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

export function isNavigable(
  navigable: Set<string>,
  page: { slugs: string[]; url: string; path: string },
): boolean {
  if (page.slugs.length === 0) return true;

  for (const candidate of [page.url, page.path]) {
    const path = normalizeMintPath(candidate);
    if (navigable.has(path)) return true;

    for (let slash = path.indexOf("/"); slash !== -1; slash = path.indexOf("/", slash + 1)) {
      const withoutPrefix = path.slice(slash + 1);
      if (navigable.has(withoutPrefix)) return true;
    }
  }

  return false;
}
