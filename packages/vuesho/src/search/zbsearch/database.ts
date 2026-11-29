/**
 * `#vuesho/zbsearch-database`, the options of the database that `zbsearchPlugin()` takes as modules: the default
 * exports of the modules that its `tokenizer`, `components` and `plugins` name, which its Vite plugin serves on the
 * server and in the browser, so both make the same database. Where the plugin names no module, and where no Vite runs
 * the site, like a test of a plugin, it is this module, which has none.
 *
 * @module
 */
import type { Components, ZBSearchPlugin } from "zbsearch";
import type { ZBSearchTokenizer } from "./engine";

/** The options of the database from the modules of `zbsearchPlugin()`, by the option that names each. */
export interface DatabaseModules {
  tokenizer?: ZBSearchTokenizer;
  components?: Components<any, any, any, any, any, any>;
  plugins?: ZBSearchPlugin[];
}

const modules: DatabaseModules | undefined = undefined;
export default modules;
