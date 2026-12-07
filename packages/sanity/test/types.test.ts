import { expectTypeOf, test } from "vitest";
import type { PageOf, PluginTheme } from "vuesho/client";
import { createSite } from "vuesho/config";
import { createSanity, sanityPlugin, type SanityPluginTypes } from "@vuesho/sanity";
import sanityTheme from "@vuesho/sanity/theme";
import liveTheme from "@vuesho/sanity/theme/live";

test("the plugin of Sanity brings a theme with its body", () => {
  const sanity = createSanity({ client: {} as never, docType: "docs" });
  const site = createSite({ sanity: sanity.source() }).plugins(sanityPlugin()).config({});
  expectTypeOf<Extract<keyof PageOf<typeof site, "sanity">["data"], symbol>>().toBeNever();
  void (sanityTheme satisfies PluginTheme<SanityPluginTypes>);
  void (liveTheme satisfies PluginTheme<SanityPluginTypes>);
  // @ts-expect-error: the theme of the plugin can't leave out the body its pages have
  const dropped: PluginTheme<SanityPluginTypes> = {};
  void dropped;
});
