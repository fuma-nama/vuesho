import { expectTypeOf, test } from "vitest";
import { twoslashPlugin } from "@vuesho/twoslash";
import { createSite, type Plugin } from "vuesho/config";

// The types come from the declarations of the builds, as a site reads them, and a type error fails `types:check`.
test("the plugin of Twoslash is a plugin of any site", () => {
  expectTypeOf(twoslashPlugin()).toExtend<Plugin>();
  createSite({ files: [] }).plugins(twoslashPlugin({ explicitTrigger: true }));
});
