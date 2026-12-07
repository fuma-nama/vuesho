import {
  computed,
  h,
  markRaw,
  toValue,
  type Component,
  type ComputedRef,
  type MaybeRefOrGetter,
} from "vue";
import { mapIcons, type SerializedLayoutProps } from "../pages/app-data";
import { mergeLayers } from "../site/merge";
import type { LayoutProps } from "../site/plugin";
import type { AIChatOptions, CustomItemType } from "vuesho/ui/layouts/shared";
import { useAppState } from "./composables";

/**
 * The layout props an app can give: those every layout shares, and `aiChat`. The props of the themes merge key by key,
 * so a theme can give part of `aiChat`, like its panel.
 */
export type AppLayoutProps = Omit<LayoutProps, "links"> & {
  /** The links of the navbar, where a link of `type: "custom"` renders a component, since these never become JSON. */
  links?: (NonNullable<LayoutProps["links"]>[number] | CustomItemType)[];
  /** The AI chat of the docs, notebook, glass and spacious layouts. */
  aiChat?: Partial<AIChatOptions>;
};

export function deserializeLayoutProps({ nav, ...props }: SerializedLayoutProps): LayoutProps {
  const out = mapIcons(props, (item) => {
    if (typeof item.icon !== "string") return item;

    const html = item.icon;
    return { ...item, icon: () => h("span", { innerHTML: html }) };
  });

  if (!nav) return out;

  const { title } = nav;
  const shownTitle =
    typeof title === "object"
      ? markRaw({ render: () => h("span", { innerHTML: title.html }) })
      : title;

  return { ...out, nav: { ...nav, title: shownTitle } };
}

/**
 * The props of a layout of the UI as a site writes them: the UI calls the color mode switch `themeSwitch`, which a site
 * writes `colorModeSwitch`, as in `ui.layoutProps`.
 */
export type SiteLayoutProps<T> = T extends { themeSwitch?: infer S }
  ? Omit<T, "themeSwitch"> & { colorModeSwitch?: S }
  : T;

function toUiNames(props: { colorModeSwitch?: unknown } | undefined): object | undefined {
  if (!props?.colorModeSwitch) return props;

  const { colorModeSwitch, ...rest } = props;
  return { ...rest, themeSwitch: colorModeSwitch };
}

/**
 * The layout props of the site for the layout component `layout` of `vuesho/ui`, like `DocsLayout`: those of the config,
 * of the themes and of the app, with `own` winning, its lists too, and the color mode switch hidden when the color mode
 * is fixed. Only the props the component declares are kept, so the others don't fall through to its element as
 * attributes, like `aiChat` in a layout without a chat. A layout of the site that renders `layout` binds them.
 */
export function useLayoutProps<T extends object>(
  layout: Component,
  own?: MaybeRefOrGetter<Partial<T> | undefined>,
): ComputedRef<Partial<T>> {
  const state = useAppState("useLayoutProps");
  const declared = typeof layout === "object" ? layout.props : undefined;
  const keys = new Set(Array.isArray(declared) ? declared : Object.keys(declared ?? {}));

  return computed(() => {
    const merged = mergeLayers<object>([
      toUiNames(state.layoutProps.value),
      toUiNames(toValue(own)),
      state.colorMode.fixed.value ? { themeSwitch: { enabled: false } } : undefined,
    ]);

    return Object.fromEntries(
      Object.entries(merged).filter(([key]) => keys.has(key)),
    ) as Partial<T>;
  });
}
