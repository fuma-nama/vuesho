import { defineComponent, h } from "vue";
import type { PageContent } from "vuesho/config";
import { SiteGraph } from "../../src/client";
import theme from "../../src/theme";

/** The theme of `graphViewPlugin()` as a site receives it, with the body of a page that writes `<SiteGraph />`. */
export const entry = {
  plugin: "graph-view",
  module: "@vuesho/graph-view/theme",
  // A body is typed by the props of its source, which a test has none of.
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
