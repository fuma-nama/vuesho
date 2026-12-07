import type { IndexModules } from "../../src/search/minisearch/modules";

let modules: IndexModules | undefined;

export function setIndexModules(next: IndexModules | undefined) {
  modules = next;
}

export { modules as default };
