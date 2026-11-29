import { expectTypeOf, test } from "vitest";
import type { PageOf, PluginTheme } from "vuesho/client";
import { createSite } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import { createObsidian, obsidianPlugin, type ObsidianPluginTypes } from "@vuesho/obsidian";
import obsidianTheme from "@vuesho/obsidian/theme";

test("a note has the frontmatter Obsidian tolerates, and the plugin brings the theme of its body", () => {
  const vault = createObsidian({ dir: "vault" });
  const site = createSite({ vault: vault.source() }).plugins(obsidianPlugin()).config({});
  expectTypeOf<PageOf<typeof site, "vault">["data"]["title"]>().toEqualTypeOf<string>();
  expectTypeOf<PageOf<typeof site, "vault">["data"]["aliases"]>().toEqualTypeOf<
    string[] | undefined
  >();
  expectTypeOf(obsidianTheme).toExtend<PluginTheme<ObsidianPluginTypes>>();
  // The site has the types of the plugin.
  expectTypeOf<NonNullable<(typeof site)["~types"]>["plugins"]["bodies"]>().toEqualTypeOf<
    ObsidianPluginTypes["bodies"]
  >();
});

test("`schema` and `metaSchema` type the data of the notes and of the meta files", () => {
  const schema = {} as StandardSchemaV1<unknown, { status: "draft" | "done"; title?: string }>;
  const metaSchema = {} as StandardSchemaV1<unknown, { title?: string; color: string }>;
  const vault = createObsidian({ dir: "vault", schema, metaSchema });
  const site = createSite({ vault: vault.source() }).plugins(obsidianPlugin());
  expectTypeOf<PageOf<typeof site, "vault">["data"]["status"]>().toEqualTypeOf<"draft" | "done">();
  expectTypeOf<PageOf<typeof site, "vault">["data"]["title"]>().toEqualTypeOf<string>();
  // @ts-expect-error a schema whose `title` isn't text
  createObsidian({ dir: "vault", schema: {} as StandardSchemaV1<unknown, { title: number }> });
});
