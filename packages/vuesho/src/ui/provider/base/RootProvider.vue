<script setup lang="ts">
import { h, useSlots, type VNodeChild } from "vue";
import { ConfigProvider } from "reka-ui";
import { I18nProvider } from "../../contexts/i18n";
import { SearchProvider } from "../../contexts/search";
import type { RootProviderProps } from "./index";
import ThemeHotKey from "./ThemeHotKey.vue";

const { dir = "ltr", theme = {}, search, i18n } = defineProps<RootProviderProps>();
const slots = useSlots();

function Body() {
  let body: () => VNodeChild = () => slots.default?.();

  if (search?.enabled !== false) {
    const { enabled: _, ...searchProps } = search ?? {};
    const children = body;

    body = () => h(SearchProvider, searchProps, children);
  }

  if (theme?.enabled !== false) {
    const { hotKey = "d" } = theme;
    const children = body;

    // The app applies the color mode, so nothing provides it.
    body = () => [hotKey !== false && h(ThemeHotKey, { hotKey }), children()];
  }

  if (i18n) {
    const children = body;

    body = () => h(I18nProvider, i18n, children);
  }

  return h(ConfigProvider, { dir }, body);
}
</script>

<template>
  <Body />
</template>
