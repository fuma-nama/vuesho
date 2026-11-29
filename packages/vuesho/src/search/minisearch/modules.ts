/**
 * `#vuesho/minisearch-modules`, the options of the index that `minisearchPlugin()` takes as modules: the default export
 * of the module that its `stemmer` names, which its Vite plugin serves on the server and in the browser, so both stem
 * words the same way. Where the plugin names no module, and where no Vite runs the site, like a test of a plugin, it is
 * this module, which has none.
 *
 * @module
 */
import type { MiniSearchStemmer } from "./engine";

/** The options of the index from the modules of `minisearchPlugin()`, by the option that names each. */
export interface IndexModules {
  stemmer?: MiniSearchStemmer;
}

const modules: IndexModules | undefined = undefined;
export default modules;
