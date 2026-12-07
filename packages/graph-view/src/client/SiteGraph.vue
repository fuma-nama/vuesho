<script setup lang="ts">
import { inject, onMounted, shallowRef, watch } from "vue";
import { addBasePath, useSite } from "vuesho/client";
import { GraphView, type Graph } from "../ui/components/graph-view";
import { getGraphPath } from "../route";
import { GraphViewKey } from "../theme";

defineSlots<{ default?: (props: { graph: Graph }) => unknown }>();

const servedByPlugin = inject(GraphViewKey, false);
if (import.meta.env.SSR && !servedByPlugin) {
  throw new Error(
    "`<SiteGraph>` shows the graph that `graphViewPlugin()` serves: add `graphViewPlugin()` of `@vuesho/graph-view` to `.plugins()` of the site.",
  );
}

const { lang } = useSite();

// The graph is made from the Markdown of every page, this one's too, so it loads once the page is mounted.
const graph = shallowRef<Graph>({ nodes: [], links: [] });

async function loadGraph(at: string) {
  const path = getGraphPath(at);
  const response = await fetch(addBasePath(path));
  if (!response.ok) {
    throw new Error(`The graph "${path}" failed to load: ${response.status}.`);
  }

  const loaded = (await response.json()) as Graph;
  const stillInLanguage = lang.value === at;
  if (stillInLanguage) graph.value = loaded;
}

onMounted(() => loadGraph(lang.value));
watch(lang, loadGraph);
</script>

<template>
  <slot :graph="graph">
    <GraphView :graph="graph" />
  </slot>
</template>
