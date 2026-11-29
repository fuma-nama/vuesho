// The global setup loads this with `ssrLoadModule()`. The server of a site with the store schema sends the pages of an
// operation, a subscription and a type, with the values of the data routes they read, and its app renders each page
// without `window` and `document`.
import { createSite } from "vuesho/config";
import { fetchSentPage, serve } from "@vuesho/testing/serve";
import { createContentApp, renderApps } from "@vuesho/testing/app";
import { createGraphQL, graphqlPlugin } from "../../src";
import { graphqlEntry } from "../entry";
import { examplesFile, storeFile } from "../render";
import { Page, playground } from "./page";

/** What the server sends for each page: its content, and the values of the data routes it reads. */
async function readPages(urls: string[]) {
  const graphql = createGraphQL({
    input: { store: storeFile },
    examples: [examplesFile],
    playground,
  });
  const source = await graphql.staticSource({ includeTypes: true });
  const get = serve(createSite(source).plugins(graphqlPlugin()));

  return Promise.all(urls.map((url) => fetchSentPage(get, url)));
}

export async function render() {
  // The source of `vuesho` runs unbundled here, with the build of Vue's compiler for Node, which warns that it ignores
  // `decodeEntities` when the server renders the descriptions. The build of `vuesho` bundles the build that reads it.
  const { warn } = console;
  console.warn = (...args: unknown[]) => {
    if (!String(args[0]).includes("decodeEntities option")) warn(...args);
  };
  const [operation, subscription, type] = await readPages([
    "/queries/customer",
    "/subscriptions/orderUpdated",
    "/objects/Customer",
  ]).finally(() => (console.warn = warn));

  return renderApps({
    operation: () => createContentApp(graphqlEntry(Page), operation!.content, operation!.data),
    subscription: () =>
      createContentApp(graphqlEntry(Page), subscription!.content, subscription!.data),
    type: () => createContentApp(graphqlEntry(Page), type!.content, type!.data),
  });
}
