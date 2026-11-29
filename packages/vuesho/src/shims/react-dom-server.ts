import { VueshoError } from "../site/error";

/**
 * Stands in for `react-dom/server.edge` in the bundled content loader. Only `serializePageTree()` reaches it, to render
 * the React nodes of a page tree, and the loader of a site uses Vuesho's own `serializePageTree()` instead, which
 * renders Vue nodes.
 */
export function renderToString(): never {
  throw new VueshoError("React is not available in vuesho.");
}
