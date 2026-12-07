import { createSite } from "vuesho/config";
import { type PluginThemeEntry, createContentApp, renderApps } from "@vuesho/testing/app";
import { fetchContent, serve } from "@vuesho/testing/serve";
import { createSanity, sanityPlugin } from "../../src";
import { fakeSanity } from "../fixtures/sanity";
import { custom, entry } from "./entry";

async function page(theme: PluginThemeEntry = entry) {
  const sanity = createSanity({ client: fakeSanity().client, docType: "docs" });
  const get = serve(createSite(sanity.source()).plugins(sanityPlugin()));
  return createContentApp(theme, await fetchContent(get, "/guide"));
}

export const render = () => renderApps({ page: () => page(), custom: () => page(custom) });
