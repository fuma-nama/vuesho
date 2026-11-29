<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from "vue";
import type ForceGraph from "force-graph";
import { useRouter } from "vuesho/client";
import type { GraphViewProps, Link, Node } from "./index";

/**
 * `ForceGraph2D` of `react-force-graph-2d` is a React wrapper of `force-graph`, which this component mounts itself. The
 * wrapper sets the props of the graph on every render, and a render follows each change of the tooltip, so the graph
 * redraws its highlight when the hovered node changes. `apply()` sets them again on that change, as the wrapper does.
 * `force-graph` and `d3-force` load once the component is mounted, as the source loads `react-force-graph-2d`.
 */
const props = defineProps<GraphViewProps & { containerRef: HTMLDivElement | null }>();
const element = useTemplateRef<HTMLDivElement>("element");
const router = useRouter();
let graph: ForceGraph<Node, Link> | undefined;
let hovered: Node | null = null;
const tooltip = shallowRef<{ x: number; y: number; content: string } | null>(null);

const handleNodeHover = (node: Node | null) => {
  if (!graph) return;
  hovered = node;

  if (node) {
    const coords = graph.graph2ScreenCoords(node.x!, node.y!);
    tooltip.value = {
      x: coords.x + 4,
      y: coords.y + 4,
      content: node.description ?? "No description",
    };
  } else {
    tooltip.value = null;
  }
};

// Custom node rendering: circle with text label below
const nodeCanvasObject = (node: Node, ctx: CanvasRenderingContext2D) => {
  const container = props.containerRef;
  if (!container) return;
  const style = getComputedStyle(container);
  const fontSize = 14;
  const radius = 5;

  // Draw circle
  ctx.beginPath();
  ctx.arc(node.x!, node.y!, radius, 0, 2 * Math.PI, false);

  const hoverNode = hovered;
  const isActive = hoverNode?.id === node.id || hoverNode?.neighbors?.includes(node.id as string);

  ctx.fillStyle = isActive
    ? style.getPropertyValue("--color-fd-primary")
    : style.getPropertyValue("--node-color");
  ctx.fill();

  // Draw text below the node
  ctx.font = `${fontSize}px Sans-Serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = getComputedStyle(container).getPropertyValue("color");
  ctx.fillText(node.text, node.x!, node.y! + radius + fontSize);
};

const linkColor = (link: Link) => {
  const container = props.containerRef;
  if (!container) return "#999";
  const style = getComputedStyle(container);
  const hoverNode = hovered;

  if (
    hoverNode &&
    typeof link.source === "object" &&
    typeof link.target === "object" &&
    (hoverNode.id === link.source.id || hoverNode.id === link.target.id)
  ) {
    return style.getPropertyValue("--color-fd-primary");
  }

  return `color-mix(in oklab, ${style.getPropertyValue("--color-fd-muted-foreground")} 50%, transparent)`;
};

// Enrich nodes with neighbors for hover effects
const enrichedNodes = computed(() => {
  const { nodes, links } = structuredClone(props.graph);
  for (const node of nodes) {
    node.neighbors = links.flatMap((link) => {
      if (link.source === node.id) return link.target as string;
      if (link.target === node.id) return link.source as string;
      return [];
    });
  }

  return {
    nodes,
    links,
  };
});

function apply() {
  graph
    ?.nodeCanvasObject(nodeCanvasObject)
    .linkColor(linkColor)
    .onNodeHover(handleNodeHover)
    .onNodeClick((node) => {
      void router.push(node.url);
    });
}

let unmounted = false;
onMounted(async () => {
  const [{ default: ForceGraph }, { forceCollide, forceLink, forceManyBody }] = await Promise.all([
    import("force-graph"),
    import("d3-force"),
  ]);
  if (unmounted || !element.value) return;
  graph = new ForceGraph<Node, Link>(element.value)
    .graphData(enrichedNodes.value)
    .linkWidth(2)
    .enableNodeDrag(true)
    .enableZoomInteraction(true);
  graph.d3Force("link", forceLink().distance(200));
  graph.d3Force("charge", forceManyBody().strength(10));
  graph.d3Force("collision", forceCollide(60));
  apply();
});
watch(enrichedNodes, (data) => graph?.graphData(data));
watch(tooltip, apply);
onUnmounted(() => {
  unmounted = true;
  graph?._destructor();
});
</script>

<template>
  <div ref="element" />
  <div
    v-if="tooltip"
    class="absolute bg-fd-popover text-fd-popover-foreground size-fit p-2 border rounded-xl shadow-lg text-sm max-w-xs"
    :style="{ top: `${tooltip.y}px`, left: `${tooltip.x}px` }"
  >
    {{ tooltip.content }}
  </div>
</template>
