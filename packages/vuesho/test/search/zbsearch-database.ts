// `#vuesho/zbsearch-database` in the tests, which alias it here: the modules a test sets, as the Vite plugin of
// `zbsearchPlugin()` serves those of its options.
import type { DatabaseModules } from "../../src/search/zbsearch/database";

let modules: DatabaseModules | undefined;

/** Sets the modules that the next database is made with, or `undefined` for none, where no Vite serves them. */
export function setDatabaseModules(next: DatabaseModules | undefined) {
  modules = next;
}

export { modules as default };
