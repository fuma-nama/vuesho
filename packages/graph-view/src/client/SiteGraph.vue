<script setup lang="ts">
import { inject, onMounted, shallowRef, watch } from "vue";
import { addBasePath, useSite } from "vuesho/client";
import { GraphView, type Graph } from "../ui/components/graph-view";
import { getGraphPath } from "../route";
import { GraphViewKey } from "../theme";

defineSlots<{ default?: (props: { graph: Graph }) => unknown }>();

// The server renders every page the build generates, so a site that shows the graph without serving it fails to build.
if (import.meta.env.SSR && !inject(GraphViewKey, false)) {
  throw new Error(
    "`<SiteGraph>` shows the graph that `graphViewPlugin()` serves: add `graphViewPlugin()` of `@vuesho/graph-view` to `.plugins()` of the site.",
  );
}

const { lang } = useSite();

// The graph is made from the Markdown of every page, this one's too, which a render of this page writes. So it loads in
// the browser once the page is mounted, where it is drawn, and the page renders on the server with an empty graph.
const graph = shallowRef<Graph>({ nodes: [], links: [] });

async function loadGraph(at: string) {
  const path = getGraphPath(at);
  const response = await fetch(addBasePath(path));
  if (!response.ok) {
    throw new Error(`The graph "${path}" failed to load: ${response.status}.`);
  }

  const loaded = (await response.json()) as Graph;
  // The graph of a language the page has left is dropped.
  if (lang.value === at) graph.value = loaded;
}

onMounted(() => loadGraph(lang.value));
watch(lang, loadGraph);
</script>

<template>
  <slot :graph="graph">
    <GraphView :graph="graph" />
  </slot>
</template>
