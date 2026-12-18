import { test } from "vitest";
import { autoTypeTablePlugin, createGenerator } from "@vuesho/typescript";
import { createSite } from "vuesho/config";

test("the plugin is a plugin of any site", () => {
  createSite({ files: [] }).plugins(
    autoTypeTablePlugin({ generator: createGenerator(), allowInternal: true }),
  );
});
