// `#vuesho/minisearch-modules` in the tests, which alias it here: the modules a test sets, as the Vite plugin of
// `minisearchPlugin()` serves those of its options.
import type { IndexModules } from "../../src/search/minisearch/modules";

let modules: IndexModules | undefined;

/** Sets the modules that the next index is made with, or `undefined` for none, where no Vite serves them. */
export function setIndexModules(next: IndexModules | undefined) {
  modules = next;
}

export { modules as default };
