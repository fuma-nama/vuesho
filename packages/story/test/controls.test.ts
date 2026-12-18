import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, expect, test } from "vitest";
import { createControlsReader } from "../src/controls";

const fixtures = path.join(import.meta.dirname, "fixtures");
// In the fixtures, for their config and their dependencies.
const dir = mkdtempSync(path.join(fixtures, "edited-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("a component edited between two reads is read again by the same reader", () => {
  const file = path.join(dir, "Edited.vue");
  const write = (props: string) =>
    writeFileSync(file, `<script setup lang="ts">\ndefineProps<{ ${props} }>();\n</script>\n`);
  const readControls = createControlsReader(path.join(fixtures, "tsconfig.json"), "test");
  const read = () => readControls("./Edited.vue", "default", path.join(dir, "page.md")).keys;

  write("a: string");
  expect(read()).toEqual(["a"]);
  write("a: string; b: number");
  expect(read()).toEqual(["a", "b"]);
});
