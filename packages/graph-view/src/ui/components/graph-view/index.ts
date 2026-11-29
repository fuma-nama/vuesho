// A port of `apps/docs/components/graph-view.tsx` of Fumadocs.
import type { LinkObject, NodeObject } from "force-graph";

export { default as GraphView } from "./GraphView.vue";

export interface Graph {
  links: Link[];
  nodes: Node[];
}

export type Node = NodeObject & NodeType;
export type Link = LinkObject<Node> & LinkType;

export interface NodeType {
  text: string;
  description?: string;
  neighbors?: string[];
  url: string;
}

export type LinkType = Record<string, unknown>;

export interface GraphViewProps {
  graph: Graph;
}
