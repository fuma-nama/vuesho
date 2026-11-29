// Loaded with `ssrLoadModule()` by the global setup: the server of a site with the chat sends a page in each layout
// that docks the chat, and its app renders it with the `.vue` files compiled for the server.
import { MockLanguageModelV4 } from "ai/test";
import { createSite, llmsPlugin, type PageContent } from "vuesho/config";
import {
  createContentPage,
  createContentApp,
  createTestApp,
  renderApps,
} from "@vuesho/testing/app";
import { chatPlugin } from "../../src/chat";
import { serve } from "@vuesho/testing/serve";
import { customSite, entry, layouts } from "./entry";

const site = createSite({
  files: Object.keys(layouts).map((layout) => ({
    type: "page" as const,
    path: `${layout}.md`,
    data: { title: "Home", layout },
  })),
}).plugins(
  { name: "body", getPageBody: () => ({ html: "<p>Welcome.</p>" }) },
  llmsPlugin(),
  chatPlugin({ model: new MockLanguageModelV4() }),
);
const get = serve(site);

async function page(layout: string) {
  const content = (await get.content(`/${layout}`)) as PageContent;
  return createContentApp(entry, content);
}

async function custom() {
  const content = (await get.content("/docs")) as PageContent;
  return createTestApp(customSite, createContentPage(content));
}

export const render = () =>
  renderApps({
    ...Object.fromEntries(Object.keys(layouts).map((layout) => [layout, () => page(layout)])),
    custom,
  });
