import { test } from "vitest";
import { autoTypeTablePlugin, createGenerator, ts2jsPlugin } from "@vuesho/typescript";
import { createSite } from "vuesho/config";

test("the plugins are plugins of any site", () => {
  createSite({ files: [] }).plugins(
    autoTypeTablePlugin({ generator: createGenerator(), allowInternal: true }),
    ts2jsPlugin({ defaultValue: "js" }),
  );
});
