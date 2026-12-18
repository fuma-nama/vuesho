import {
  computed,
  defineComponent,
  Fragment,
  h,
  onBeforeUpdate,
  shallowRef,
  toValue,
  type AnchorHTMLAttributes,
  type Component,
  type ComputedRef,
  type FunctionalComponent,
  type MaybeRefOrGetter,
  type Slots,
  type VNode,
  type VNodeChild,
} from "vue";
import { useI18n } from "../../../contexts/i18n";
import { Link } from "vuesho/client";
import type { BaseLayoutProps } from "..";
import { renderNode } from "../../../utils/render-node";
import {
  LanguageSelect,
  LanguageSelectText,
  type LanguageSelectProps,
  type LanguageSelectTextProps,
} from "../slots/language-select";
import {
  FullSearchTrigger,
  SearchTrigger,
  type FullSearchTriggerProps,
  type SearchTriggerProps,
} from "../slots/search-trigger";
import { ThemeSwitch, type ThemeSwitchProps } from "../slots/theme-switch";

export { default as LinkItem } from "./LinkItem.vue";
export { default as AIChatPanel } from "./AIChatPanel.vue";
export { default as AIChatTrigger } from "./AIChatTrigger.vue";
export { default as SkipToContent } from "./SkipToContent.vue";

/** The slots of every layout. Each replaces a part of the layout and receives what the part receives, as slot props. */
export interface BaseSlots {
  /** The title of the navbar. It receives the attributes of a link. */
  "nav-title"?: (props: AnchorHTMLAttributes) => VNodeChild;
  "theme-switch"?: (props: ThemeSwitchProps) => VNodeChild;
  /** The small search button. */
  "search-trigger-sm"?: (props: SearchTriggerProps) => VNodeChild;
  /** The search button with the shortcut. */
  "search-trigger-full"?: (props: FullSearchTriggerProps) => VNodeChild;
  /** The language switch. It receives its content, like an icon, as `children`. */
  "language-select"?: (props: LanguageSelectProps & { children?: VNode }) => VNodeChild;
  /** The name of the current language. */
  "language-select-text"?: (props: LanguageSelectTextProps) => VNodeChild;
}

/** The parts of every layout, as components. Each is the slot of the layout, or the part of Fumadocs UI. */
export interface BaseParts {
  navTitle: Component;
  themeSwitch: Component | false;
  searchTrigger: { sm: Component; full: Component } | false;
  languageSelect: { root: Component; text: Component } | false;
}

export interface SlotParts<Name extends string> {
  (name: Name, fallback: Component): Component;
  /** Whether the layout has the slot `name`. */
  has(name: Name): boolean;
}

/**
 * Returns the parts of a layout as components. `part(name, fallback)` renders the slot `name` of the layout with the
 * props that the part receives, or `fallback` without the slot. The slots of the part reach the slot as VNode props, as
 * they are props of a component of the source: its default slot as `children`, and each other slot by its name. A part
 * is the same component on every call, and renders again when a slot is added or removed.
 */
export function useSlotParts<S extends object>(slots: S): SlotParts<keyof S & string> {
  const given = slots as Slots;
  const keys = () => Object.keys(given).join(" ");
  const names = shallowRef(keys());
  onBeforeUpdate(() => {
    names.value = keys();
  });
  const parts = new Map<string, Component>();

  const toPart = (name: string, fallback: Component) => {
    let part = parts.get(name);
    if (!part) {
      const render: FunctionalComponent = (props, { slots: children }) => {
        void names.value;
        const slot = given[name];
        if (!slot) return h(fallback, props, children);
        // VNodes rather than components, so the content is patched when the part renders again, not mounted anew.
        const content: Record<string, VNode> = {};
        for (const [key, render] of Object.entries(children)) {
          if (typeof render === "function") {
            content[key === "default" ? "children" : key] = h(Fragment, render());
          }
        }
        return slot({ ...props, ...content });
      };
      render.inheritAttrs = false;
      parts.set(name, (part = render));
    }
    return part;
  };
  toPart.has = (name: string) => names.value.split(" ").includes(name);
  return toPart;
}

export interface BaseSlotsProps<P extends BaseLayoutProps = BaseLayoutProps> extends Pick<
  P,
  "nav"
> {
  themeSwitch: Omit<NonNullable<P["themeSwitch"]>, "enabled">;
  searchToggle: Omit<NonNullable<P["searchToggle"]>, "enabled">;
}

export function baseSlots({ useProps }: { useProps: () => MaybeRefOrGetter<BaseSlotsProps> }) {
  const InlineThemeSwitch = defineComponent({
    name: "InlineThemeSwitch",
    inheritAttrs: false,
    setup(_, { attrs }) {
      const props = useProps();

      return () => {
        return h(ThemeSwitch, { ...attrs, ...toValue(props).themeSwitch });
      };
    },
  });

  const InlineSearchTrigger = defineComponent({
    name: "InlineSearchTrigger",
    inheritAttrs: false,
    setup(_, { attrs }) {
      const props = useProps();

      return () => {
        return h(SearchTrigger, { ...attrs, ...toValue(props).searchToggle.sm });
      };
    },
  });

  const InlineSearchTriggerFull = defineComponent({
    name: "InlineSearchTriggerFull",
    inheritAttrs: false,
    setup(_, { attrs }) {
      const props = useProps();

      return () => {
        return h(FullSearchTrigger, { ...attrs, ...toValue(props).searchToggle.full });
      };
    },
  });

  const InlineNavTitle = defineComponent({
    name: "InlineNavTitle",
    inheritAttrs: false,
    props: { href: { type: String, default: "/" } },
    setup(props, { attrs }) {
      const layout = useProps();

      return () => {
        const { url = props.href, title } = toValue(layout).nav ?? {};

        if (typeof title === "function") return h(title, { href: url, ...attrs });
        return h(Link, { href: url, ...attrs }, () => renderNode(title));
      };
    },
  });

  return {
    useBaseSlots(
      options: MaybeRefOrGetter<BaseLayoutProps>,
      part: SlotParts<keyof BaseSlots>,
    ): {
      baseSlots: ComputedRef<BaseParts>;
      baseProps: ComputedRef<BaseSlotsProps>;
    } {
      const { locales } = useI18n();

      return {
        baseSlots: computed(() => {
          const {
            searchToggle: { enabled: searchToggleEnabled = true } = {},
            themeSwitch: { enabled: themeSwitchEnabled = true } = {},
          } = toValue(options);
          const i18n =
            (locales.value ?? []).length > 1 ||
            part.has("language-select") ||
            part.has("language-select-text");

          return {
            navTitle: part("nav-title", InlineNavTitle),
            themeSwitch: themeSwitchEnabled && part("theme-switch", InlineThemeSwitch),
            languageSelect: i18n
              ? {
                  root: part("language-select", LanguageSelect),
                  text: part("language-select-text", LanguageSelectText),
                }
              : false,
            searchTrigger: searchToggleEnabled && {
              sm: part("search-trigger-sm", InlineSearchTrigger),
              full: part("search-trigger-full", InlineSearchTriggerFull),
            },
          };
        }),
        baseProps: computed(() => {
          const {
            nav,
            searchToggle: { enabled: _searchToggleEnabled, ...searchToggle } = {},
            themeSwitch: { enabled: _themeSwitchEnabled, ...themeSwitch } = {},
          } = toValue(options);

          return {
            nav,
            searchToggle,
            themeSwitch,
          };
        }),
      };
    },
  };
}
