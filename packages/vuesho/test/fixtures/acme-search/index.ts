// The search engine of a package built on Vuesho, as the docs write it: a plugin and a theme from public entries only.
import type { AppShape, Plugin } from "vuesho/config";
import {
  createIndexRoutes,
  getIndexValues,
  createSearchRootProps,
  type SearchOptions,
} from "vuesho/search";
import searchIndex, { type AcmeIndex } from "./engine";

export function acmeSearchPlugin<C extends AppShape>(options: SearchOptions<C> = {}): Plugin<C> {
  return {
    name: "acme-search",
    theme: "acme-search/theme",
    rootProps: createSearchRootProps(options, function () {
      return getIndexValues(this, options);
    }),
    routes(fns) {
      createIndexRoutes(this, fns, options, async (indexes) => {
        const index: AcmeIndex = (await indexes()).map((page) => ({
          url: page.url,
          title: page.title,
          text: page.structuredData.contents.map((item) => item.content).join(" "),
        }));
        return { export: () => index, search: searchIndex(index) };
      });
    },
  };
}
