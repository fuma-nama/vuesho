import type { LinearClient } from "@linear/sdk";
import { expectTypeOf, test } from "vitest";
import type { PageOf, PluginTheme } from "vuesho/client";
import { createSite } from "vuesho/config";
import { createLinear, linearPlugin, type LinearPluginTypes } from "@vuesho/linear";
import linearTheme from "@vuesho/linear/theme";

test("a page has the title of its document, and the plugin brings the theme of its body", () => {
  const linear = createLinear({ client: {} as LinearClient });
  const site = createSite({
    handbook: linear.source({ filter: { slugId: { eq: "9f8e7d6c5b4a" } } }),
  })
    .plugins(linearPlugin())
    .config({});
  expectTypeOf<PageOf<typeof site, "handbook">["data"]["title"]>().toEqualTypeOf<string>();
  expectTypeOf<PageOf<typeof site, "handbook">["data"]["icon"]>().toEqualTypeOf<
    string | undefined
  >();
  expectTypeOf(linearTheme).toExtend<PluginTheme<LinearPluginTypes>>();
  expectTypeOf<NonNullable<(typeof site)["~types"]>["plugins"]["bodies"]>().toEqualTypeOf<
    LinearPluginTypes["bodies"]
  >();
  // @ts-expect-error a filter of a field that documents don't have
  linear.source({ filter: { priority: { eq: 1 } } });
});
