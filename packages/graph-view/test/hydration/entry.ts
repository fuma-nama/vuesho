import { defineComponent, h } from "vue";
import type { PageContent } from "vuesho/config";
import { SiteGraph } from "../../src/client";
import theme from "../../src/theme";

export const entry = {
  plugin: "graph-view",
  module: "@vuesho/graph-view/theme",
  theme: { ...theme, bodies: { graph: defineComponent(() => () => h(SiteGraph)) as never } },
};

export const content: PageContent = {
  url: "/",
  kind: "content",
  params: {},
  data: {},
  pageData: { title: "Graph" },
  toc: [],
  body: { type: "graph", props: {} },
};
