import {
  defineComponent,
  h,
  useSlots,
  type Component,
  type FunctionalComponent,
  type VNodeChild,
} from "vue";
import {
  getSlotComponents,
  resolveReplacingSlot,
  useAppState,
  type BuiltInLayoutSlots,
} from "vuesho/internal";
import { renderNode } from "../../ui/layouts/shared/render-node";

/** A node of an option of the layout or page props, like `sidebar.banner`, which only some layouts have. */
export function readOptionNode(
  props: object | undefined,
  option: string,
  key: string,
): string | Component | undefined {
  const value: unknown = props && Reflect.get(props, option);
  const node: unknown = value && typeof value === "object" ? Reflect.get(value, key) : undefined;

  const isNode =
    typeof node === "string" || typeof node === "function" || (typeof node === "object" && !!node);

  return isNode ? (node as string | Component) : undefined;
}

export interface LayoutSlots {
  default?: () => VNodeChild;
  "sidebar-banner"?: () => VNodeChild;
  "sidebar-footer"?: () => VNodeChild;
  "toc-header"?: () => VNodeChild;
  "toc-footer"?: () => VNodeChild;
  "page-actions"?: () => VNodeChild;
  "page-bottom"?: () => VNodeChild;
}

/**
 * Renders the slots that add to a place. Call the returned getter while rendering, since a slot of the template and the
 * props can come and go. It gives the same component each time, or `undefined` when all are empty, so the layout keeps
 * its own content.
 */
export function useLayoutSlots(): (
  name: Exclude<keyof LayoutSlots, "default">,
  own?: () => string | Component | undefined,
) => () => Component | undefined {
  const { theme } = useAppState();
  const slots = useSlots();

  return (name, own) => {
    const components = getSlotComponents(theme, name);
    // This is a stateful component, because a functional component given here would replace the part of the layout
    // it goes to.
    const content = defineComponent({
      name: "LayoutSlot",
      setup: () => () => {
        const node = own?.();

        return [
          ...components.map((component) => h(component)),
          slots[name]?.(),
          node !== undefined && renderNode(node),
        ];
      },
    });

    return () =>
      components.length > 0 || slots[name] || own?.() !== undefined ? content : undefined;
  };
}

/** Whether the parts are those of a layout or of its page. */
export type PartsOf = "layout" | "page";

/**
 * The parts of a layout, by the name a site gives each: whether it is a part of the layout or of its page, and the slot of
 * the UI it fills.
 */
export type LayoutParts = Record<string, readonly [of: PartsOf, slot: string]>;

type ReplacingSlot = {
  [K in keyof BuiltInLayoutSlots]: BuiltInLayoutSlots[K] extends "replace" ? K : never;
}[keyof BuiltInLayoutSlots];

/**
 * Where each part of the layouts of `vuesho/layouts` goes, the layout or its page, by the name a site gives it, with the
 * name of the slot of the UI it fills. Every layout passes on every part, and its UI renders those it has. The type
 * lists every replacing slot of the layouts, so a part that a ported update adds is a type error until it is here.
 */
const PARTS = {
  "layout-container": ["layout", "container"],
  "nav-title": ["layout", "nav-title"],
  "color-mode-switch": ["layout", "theme-switch"],
  "search-trigger-sm": ["layout", "search-trigger-sm"],
  "search-trigger-full": ["layout", "search-trigger-full"],
  "language-select": ["layout", "language-select"],
  "language-select-text": ["layout", "language-select-text"],
  header: ["layout", "header"],
  actions: ["layout", "actions"],
  sidebar: ["layout", "sidebar"],
  "sidebar-trigger": ["layout", "sidebar-trigger"],
  "sidebar-collapse-trigger": ["layout", "sidebar-collapse-trigger"],
  "sidebar-drawer": ["layout", "sidebar-drawer"],
  "page-container": ["page", "container"],
  breadcrumb: ["page", "breadcrumb"],
  footer: ["page", "footer"],
  toc: ["page", "toc"],
  "toc-popover": ["page", "toc-popover"],
  "toc-dropdown": ["page", "toc-dropdown"],
} satisfies Record<ReplacingSlot, LayoutParts[string]>;

// A layout and its page both have a part `container`, so a site names it after the one it replaces.
type SiteName<K, Of extends PartsOf> = K extends "theme-switch"
  ? "color-mode-switch"
  : K extends "container"
    ? `${Of}-container`
    : K;

export type PartSlots<S, Of extends PartsOf> = {
  [K in keyof S as K extends "default" ? never : SiteName<K, Of>]: S[K];
};

/**
 * Renders the slots that replace a part of a layout or of its page, as `of` says, by the names of the slots of the UI:
 * those of every layout, and the layout's own `parts`. A slot of the template wins over the components of the themes,
 * which are read only without it. Call the returned getter while rendering, since a slot of the template can come and go.
 */
export function useLayoutParts(
  of: PartsOf,
  own: LayoutParts = {},
): () => Record<string, Component> {
  const { theme } = useAppState();
  const slots = useSlots();
  const parts: { name: string; ui: string; component: FunctionalComponent }[] = [];

  for (const [name, [to, ui]] of Object.entries({ ...PARTS, ...own })) {
    if (to !== of) continue;

    const component: FunctionalComponent = (props) => {
      const own = slots[name];
      if (own) return own(props);

      const last = resolveReplacingSlot(theme, name);
      return last && h(last, props);
    };

    component.inheritAttrs = false;
    parts.push({ name, ui, component });
  }

  return () => {
    const shown: Record<string, Component> = {};
    for (const { name, ui, component } of parts) {
      if (slots[name] || resolveReplacingSlot(theme, name)) shown[ui] = component;
    }

    return shown;
  };
}

/**
 * The slots of a layout for `ThemeSlots`: those of `Adding` add to a place, those of `Parts` replace a part, and
 * `page-content` wraps the content of the page.
 */
export type ThemeSlotsOf<Adding, Parts> = { [K in Exclude<keyof Adding, "default">]: "add" } & {
  [K in Exclude<keyof Parts, "default">]: "replace";
} & { "page-content": "wrap" };
