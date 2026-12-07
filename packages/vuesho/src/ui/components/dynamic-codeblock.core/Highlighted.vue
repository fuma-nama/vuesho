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

// An async component stands for the source's `use()`. On the server, its `setup()` returns the loader's promise
// (`apiAsyncComponent.ts` of Vue), so the server renders the highlighted code: Vue's docs don't promise this, and
// `test/ui/dynamic-codeblock.test.ts` fails if a release of Vue changes it.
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
