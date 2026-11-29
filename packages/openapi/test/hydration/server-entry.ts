// The global setup loads this with `ssrLoadModule()`. The server of a site with the museum sends the page of a tag and
// the value of the data route of the document, and its app renders the page without `window` and `document`.
import { createSite } from "vuesho/config";
import { fetchSentPage, serve } from "@vuesho/testing/serve";
import { createContentApp, renderApps } from "@vuesho/testing/app";
import { createOpenAPI, openapiPlugin } from "../../src";
import { museum, openapiEntry } from "../render";

/** What the server sends for the page: its content, and the values of the data routes it reads. */
async function readPage() {
  const openapi = createOpenAPI({ input: { museum } });
  const source = await openapi.staticSource({ per: "tag" });
  const get = serve(createSite(source).plugins(openapiPlugin()));
  return fetchSentPage(get, "/tickets");
}

export async function render() {
  // The source of `vuesho` runs unbundled here, with the build of Vue's compiler for Node, which warns that it ignores
  // `decodeEntities` when the server renders the descriptions. The build of `vuesho` bundles the build that reads it.
  const { warn } = console;
  console.warn = (...args: unknown[]) => {
    if (!String(args[0]).includes("decodeEntities option")) warn(...args);
  };
  const page = await readPage().finally(() => (console.warn = warn));
  return renderApps({ page: () => createContentApp(openapiEntry(), page.content, page.data) });
}
