import { expectTypeOf, test } from "vitest";
import type { PageOf } from "vuesho/client";
import { createSite } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import type { PluginTheme } from "vuesho/client";
import { createLocalHtml, localHtmlPlugin } from "@vuesho/local-html";
import type { LocalHtmlPluginTypes } from "../src/source";
import localHtmlTheme from "@vuesho/local-html/theme";

test("a page has the title, the description and the metadata of its document, and the body `local-html`", () => {
  const pages = createLocalHtml({ dir: "pages" });
  const site = createSite({ pages: pages.source() }).plugins(localHtmlPlugin()).config({});
  type Data = PageOf<typeof site, "pages">["data"];
  expectTypeOf<Data["title"]>().toEqualTypeOf<string>();
  expectTypeOf<Data["metadata"]>().toEqualTypeOf<Record<string, string>>();
  expectTypeOf<Extract<keyof Data, symbol>>().toBeNever();
  expectTypeOf<NonNullable<(typeof site)["~types"]>["plugins"]["bodies"]>().toEqualTypeOf<
    LocalHtmlPluginTypes["bodies"]
  >();
  expectTypeOf(localHtmlTheme).toExtend<PluginTheme<LocalHtmlPluginTypes>>();
});

test("`metaSchema` validates the meta files with the fields of a folder", () => {
  createLocalHtml({
    dir: "pages",
    metaSchema: {} as StandardSchemaV1<unknown, { title?: string; color: string }>,
  });
  // @ts-expect-error a schema whose `title` isn't text
  createLocalHtml({ dir: "pages", metaSchema: {} as StandardSchemaV1<unknown, { title: number }> });
});
