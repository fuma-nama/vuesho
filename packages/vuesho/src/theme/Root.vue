<script setup lang="ts">
import { computed, h, useSlots } from "vue";
import { useRouter } from "vuesho/client";
import {
  getSlotComponents,
  resolveLanguageLink,
  resolveReplacingSlot,
  useAppState,
} from "vuesho/internal";
import { RootProvider, type RootProviderProps } from "../ui/provider/base";
import PlatformKey from "./PlatformKey.vue";

/**
 * The root component around every page. Its slots `layout-top` and `layout-bottom` render the components that `slots`
 * of the theme gives, then what a site's own root puts in them.
 */
const state = useAppState();
const slots = useSlots();

const renderContent = (name: "layout-top" | "layout-bottom") => [
  ...getSlotComponents(state.theme, name).map((component) => h(component)),
  slots[name]?.(),
];

// The options of the search come from the `rootProps` of the plugins. `refresh()` of the router gives the app new data
// of the site, with them.
const SearchDialog = resolveReplacingSlot(state.theme, "search-dialog");
const search = computed<RootProviderProps["search"]>(() => {
  if (!SearchDialog) return { enabled: false };
  const { hotKey, ...options } = state.site.rootProps.search ?? {};

  return {
    SearchDialog,
    ...options,
    // The UI compares a key of text with the `key` of the event, which a held modifier never is, so a modifier matches
    // while it is held.
    ...(hotKey && {
      hotKey: hotKey.map(({ key, display }) => {
        const keys = typeof key === "string" ? [key] : key;
        return {
          display: typeof display === "string" ? display : () => h(PlatformKey, display),
          key: (event: KeyboardEvent) =>
            keys.some((each) => event.key === each || event.getModifierState(each)),
        };
      }),
    }),
  };
});

const router = useRouter();
const i18n = computed(() => {
  if (!state.site.i18n) return;

  // The provider has no `languages` prop: passed to it, the list would fall through as an attribute, which Vue
  // warns about.
  const { languages: _, ...providerProps } = state.site.i18n;
  return {
    ...providerProps,
    "onUpdate:locale": (lang: string) => {
      void router.push(resolveLanguageLink(state, lang, router.currentRoute.value.path));
    },
  };
});

// The UI calls the color mode `theme`. Its hot key comes from the color mode of the site, and is `false` when the color
// mode is fixed, for the site or for the shown page.
const theme = computed<RootProviderProps["theme"]>(() => ({
  hotKey: state.colorMode.fixed.value ? false : state.site.colorMode.hotKey,
}));

const Top = () => renderContent("layout-top");
const Bottom = () => renderContent("layout-bottom");
</script>

<template>
  <RootProvider :search="search" :theme="theme" :i18n="i18n" :dir="state.site.dir">
    <Top />
    <slot />
    <Bottom />
  </RootProvider>
</template>
