// This module stands for `virtual:vuesho/routes` when tests run the app of `src/app/site-app.ts`. Its custom pages
// print the page on screen.
import { defineComponent, h, type Component } from "vue";
import {
  useColorMode,
  useDataRoute,
  usePage,
  usePageTree,
  useRoute,
  useSite,
  addBasePath,
} from "vuesho/client";
import type { RouteRecord } from "../../src/app/app";

const Custom = defineComponent({
  setup() {
    const page = usePage();
    return () => {
      const { kind, pageData } = page.value;
      const params = page.value.kind === "custom" ? JSON.stringify(page.value.params) : "";
      return h("main", `${kind}:${pageData.title}:${params}`);
    };
  },
});

const Probe = defineComponent({
  setup() {
    const route = useRoute();
    const site = useSite();
    const tree = usePageTree();
    const { preference, isDark } = useColorMode();
    const page = usePage();
    return () =>
      h("main", [
        h(
          "pre",
          JSON.stringify({
            path: route.path,
            query: route.query,
            params: route.params,
            href: route.href,
            title: page.value.pageData.title,
            name: site.name.value,
            description: site.description.value,
            lang: site.lang.value,
            dir: site.dir.value,
            tree: tree.value.$id,
            preference: preference.value ?? null,
            isDark: isDark.value ?? null,
            url: addBasePath("/a b?c#d"),
          }),
        ),
      ]);
  },
});

const Greet = defineComponent({
  props: { name: { type: String, required: true }, count: Number },
  setup(props) {
    const page = usePage();
    return () => {
      const own = page.value.kind === "custom" ? JSON.stringify(page.value.props) : "";
      return h("main", `greet:${props.name}:${props.count}:${own}`);
    };
  },
});

const Stars = defineComponent({
  setup() {
    const route = useRoute();
    const page = usePage();
    const value = useDataRoute(() => `/api${route.path}.json`);
    const shared = useDataRoute("/api/shared.json");
    return () =>
      h("main", [
        h(
          "pre",
          JSON.stringify({
            path: route.path,
            title: page.value.pageData.title,
            value: value.value ?? null,
            shared: shared.value ?? null,
          }),
        ),
      ]);
  },
});

const record = (path: string, component: Component = Custom): RouteRecord => ({
  path,
  component: async () => ({ default: component }),
});

export const routes: RouteRecord[] = [
  record("/about"),
  record("/probe", Probe),
  record("/probe/[id]", Probe),
  record("/stars", Stars),
  record("/showcase/[slug]"),
  record("/greet/[name]", Greet),
  record("/[...rest]"),
];
