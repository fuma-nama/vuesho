import type { DatabaseModules } from "../../src/search/zbsearch/database";

let modules: DatabaseModules | undefined;

export function setDatabaseModules(next: DatabaseModules | undefined) {
  modules = next;
}

export { modules as default };
