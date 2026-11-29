/**
 * A region of the docs layout, drawn by `SlotMap`: a slot, a note on what the layout renders there, or a box that holds
 * others. A box with a `slot` is the part that the slot replaces, or wraps when `wrap` is set.
 */
export interface Box {
  slot?: string;
  label?: string;
  note?: string;
  wrap?: boolean;
  /** Lays out the children in a row. */
  row?: boolean;
  /** Lays out the children as the columns of the layout on a wide screen. */
  columns?: boolean;
  children?: Box[];
}

/** Where each slot renders, for the Markdown of the map. */
export const descriptions: Record<string, string> = {
  "layout-top": "Above every page",
  "layout-bottom": "Below every page",
  "sidebar-banner": "At the top of the sidebar",
  "sidebar-footer": "At the bottom of the sidebar",
  "page-actions": "Under the description, after the Markdown buttons",
  "page-content": "Around the content of the page",
  "page-bottom": "Under the content, above the previous and next links",
  "toc-header": "Above the table of contents",
  "toc-footer": "Below the table of contents",
  "layout-container": "The grid of the layout",
  sidebar: "The sidebar",
  "nav-title": "The site name",
  "search-trigger-full": "The search button",
  "search-trigger-sm": "The search button on small screens",
  "language-select": "The language menu",
  "language-select-text": "The name of the current language, in the language menu",
  "color-mode-switch": "The color mode button",
  "page-container": "The page, inside the layout",
  breadcrumb: "The breadcrumb",
  footer: "The previous and next links",
  toc: "The table of contents",
  "toc-popover": "The table of contents on small screens",
  header: "The navbar on small screens",
  "sidebar-trigger": "The button that opens the sidebar",
};

/** The slots that add to a place, and `page-content`, which wraps the content. */
export const adding: Box = {
  children: [
    { row: true, children: [{ slot: "layout-top" }, { note: "Above every page" }] },
    {
      columns: true,
      children: [
        {
          label: "Sidebar",
          children: [
            { slot: "sidebar-banner" },
            { note: "Page links" },
            { slot: "sidebar-footer" },
          ],
        },
        {
          label: "Page",
          children: [
            { note: "Title and description" },
            { row: true, children: [{ note: "Markdown buttons" }, { slot: "page-actions" }] },
            { slot: "page-content", wrap: true, children: [{ note: "Content" }] },
            { slot: "page-bottom" },
            { note: "Previous and next links" },
          ],
        },
        {
          label: "On This Page",
          children: [{ slot: "toc-header" }, { note: "Heading links" }, { slot: "toc-footer" }],
        },
      ],
    },
    { row: true, children: [{ slot: "layout-bottom" }, { note: "Below every page" }] },
  ],
};

const page: Box = {
  slot: "page-container",
  children: [{ slot: "breadcrumb" }, { note: "Title and content" }, { slot: "footer" }],
};

/** The parts that a slot replaces, on a wide screen. */
export const replacingDesktop: Box = {
  slot: "layout-container",
  children: [
    {
      columns: true,
      children: [
        {
          slot: "sidebar",
          children: [
            { slot: "nav-title" },
            { slot: "search-trigger-full" },
            { note: "Page links" },
            { slot: "language-select", row: true, children: [{ slot: "language-select-text" }] },
            { slot: "color-mode-switch" },
          ],
        },
        page,
        { slot: "toc", children: [{ note: "Heading links" }] },
      ],
    },
  ],
};

/** The parts that a slot replaces, on a small screen. */
export const replacingMobile: Box = {
  slot: "layout-container",
  children: [
    {
      slot: "header",
      row: true,
      children: [{ slot: "nav-title" }, { slot: "search-trigger-sm" }, { slot: "sidebar-trigger" }],
    },
    { slot: "toc-popover", children: [{ note: "Heading links" }] },
    page,
  ],
};

/** The slots of the boxes in the order they are drawn, each once. */
export function slotsOf(...boxes: Box[]): string[] {
  const out = new Set<string>();
  const visit = (box: Box) => {
    if (box.slot) out.add(box.slot);
    for (const child of box.children ?? []) visit(child);
  };
  for (const box of boxes) visit(box);
  return [...out];
}
