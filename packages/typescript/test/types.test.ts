import { test } from "vitest";
import { autoTypeTablePlugin, createGenerator, ts2jsPlugin } from "@vuesho/typescript";
import { createSite } from "vuesho/config";

// read from the declarations of the build, as a site reads them: a type error fails `types:check`
test("the plugins are plugins of any site", () => {
  createSite({ files: [] }).plugins(
    autoTypeTablePlugin({ generator: createGenerator(), allowInternal: true }),
    ts2jsPlugin({ defaultValue: "js" }),
  );
});
