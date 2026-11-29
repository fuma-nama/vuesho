<script setup lang="ts">
import { computed, defineAsyncComponent, type Component, type VNodeChild } from "vue";
import type { Highlighter } from "vuesho/highlight";
import { toVNodes, type Components } from "../../hast";
import { loadLanguage } from "./context";

const props = defineProps<{
  highlighter: Highlighter;
  lang: string;
  code: string;
  components: Partial<Components>;
}>();
const slots = defineSlots<{
  fallback?: () => VNodeChild;
}>();

function Node(): VNodeChild {
  return toVNodes(props.highlighter.codeToHast(props.code, { lang: props.lang }), {
    components: props.components,
  });
}

/**
 * `Node`, once the language is loaded. While it loads, an async component renders the block, as the source's `use()`
 * suspends. A ref filled in `onMounted()` would render the plain lines first in the browser, so hydration would replace
 * the highlighted HTML of the server, as a test of `test/ui/dynamic-codeblock.test.ts` shows.
 *
 * The browser keeps the HTML of the server until the loader resolves, then hydrates it, as Vue's lazy hydration does
 * (https://vuejs.org/guide/components/async.html#lazy-hydration). On the server, `setup()` of an async component returns
 * the loader's promise (`apiAsyncComponent.ts` of Vue), so the server renders the highlighted code. Vue's docs don't
 * promise this, and the first test of `test/ui/dynamic-codeblock.test.ts` fails if a release of Vue changes it. In the
 * browser, the fallback shows while the language loads, and a failed load reaches the error handlers, as `use()` throws
 * in the source.
 */
const Loaded = computed((): Component => {
  const { highlighter, lang } = props;
  if (!highlighter.loadLanguage) return Node;
  const result = loadLanguage(
    highlighter as Highlighter & Required<Pick<Highlighter, "loadLanguage">>,
    lang,
  );
  if (result === true) return Node;
  return defineAsyncComponent({
    loader: () => result.then(() => Node),
    loadingComponent: () => slots.fallback?.(),
    delay: 0,
  });
});
</script>

<template>
  <component :is="Loaded" />
</template>
