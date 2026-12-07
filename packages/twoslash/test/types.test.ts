import { expectTypeOf, test } from "vitest";
import { twoslashPlugin } from "@vuesho/twoslash";
import { createSite, type Plugin } from "vuesho/config";

test("the plugin of Twoslash is a plugin of any site", () => {
  expectTypeOf(twoslashPlugin()).toExtend<Plugin>();
  createSite({ files: [] }).plugins(twoslashPlugin({ explicitTrigger: true }));
});
