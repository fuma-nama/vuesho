import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "vitest";
import { fluxPlugin } from "../src";

test("the plugin names the stylesheet of the layout, which the package exports", () => {
  const { stylesheet } = fluxPlugin();
  expect(stylesheet).toBe("@vuesho/flux/css/flux.css");
  const file = createRequire(import.meta.url).resolve(stylesheet!);
  expect(readFileSync(file, "utf8")).toContain('@source "../../dist";');
});
