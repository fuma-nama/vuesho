// The global setup loads this with `ssrLoadModule()`. The server of a site with the chat document sends the page of a
// document and the value of the data route of the document, and its app renders the page without `window` and
// `document`.
import { createSite } from "vuesho/config";
import { fetchSentPage, serve } from "@vuesho/testing/serve";
import { createContentApp, renderApps } from "@vuesho/testing/app";
import { asyncapiPlugin, createAsyncAPI } from "../../src";
import { chat } from "../fixtures/chat";
import { asyncapiEntry } from "../render";

/** What the server sends for the page: its content, and the values of the data routes it reads. */
async function readPage() {
  const asyncapi = createAsyncAPI({ input: { chat } });
  const source = await asyncapi.staticSource({ per: "file" });
  const get = serve(createSite(source).plugins(asyncapiPlugin()));
  return fetchSentPage(get, "/chat");
}

export async function render() {
  // The source of `vuesho` runs unbundled here, with the build of Vue's compiler for Node, which warns that it ignores
  // `decodeEntities` when the server renders the descriptions. The build of `vuesho` bundles the build that reads it.
  const { warn } = console;
  console.warn = (...args: unknown[]) => {
    if (!String(args[0]).includes("decodeEntities option")) warn(...args);
  };
  const page = await readPage().finally(() => (console.warn = warn));
  return renderApps({ page: () => createContentApp(asyncapiEntry(), page.content, page.data) });
}
