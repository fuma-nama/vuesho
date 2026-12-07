import { createSite } from "vuesho/config";
import { type PluginThemeEntry, createContentApp, renderApps } from "@vuesho/testing/app";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createNotion, notionPlugin } from "../../src";
import { dataSourceId, fakeNotion } from "../fixtures/notion";
import { custom, entry } from "./entry";

async function page(theme: PluginThemeEntry = entry) {
  const notion = createNotion({ client: fakeNotion().client, dataSourceId });
  const get = serve(createSite(notion.source()).plugins(notionPlugin()));
  return createContentApp(theme, await fetchContent(get, "/intro"));
}

export const render = () => renderApps({ page: () => page(), custom: () => page(custom) });
