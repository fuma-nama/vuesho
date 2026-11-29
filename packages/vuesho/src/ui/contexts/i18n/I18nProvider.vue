<script setup lang="ts">
import { provide, toRef } from "vue";
import { useRoute, useRouter } from "vuesho/client";
import { TranslationProvider } from "../../translate";
import { LocaleKey } from "./context";
import type { I18nProviderProps } from "./index";

const props = withDefaults(defineProps<I18nProviderProps>(), {
  locales: () => [],
  hideLocale: "never",
  translations: () => ({}),
});
const router = useRouter();
const route = useRoute();
const pathname = toRef(() => route.path);
const onChange = (value: string) => {
  if (props["onUpdate:locale"]) {
    return props["onUpdate:locale"](value);
  }
  let path = pathname.value;
  if (
    props.hideLocale === "never" ||
    (props.hideLocale === "default-locale" && props.locale !== props.defaultLanguage)
  ) {
    const end = path.indexOf("/", 1);
    path = end === -1 ? "/" : path.slice(end);
  }

  // With `always`, the prefix is still added, so that the middleware can update the locale cookie before it redirects.
  if (props.hideLocale !== "default-locale" || value !== props.defaultLanguage) {
    path = `/${value}${path === "/" ? "" : path}`;
  }

  void router.push(path);
};

provide(LocaleKey, {
  locale: toRef(props, "locale"),
  locales: toRef(props, "locales"),
  onChange,
});
</script>

<template>
  <TranslationProvider :translations="translations">
    <slot />
  </TranslationProvider>
</template>
