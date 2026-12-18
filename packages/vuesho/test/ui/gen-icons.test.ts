import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "vuesho-icons-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("the icons a package imports from Lucide are generated in its `src/ui/icons.ts`", () => {
  mkdirSync(path.join(dir, "src/ui/rate"), { recursive: true });
  const file = path.join(dir, "src/ui/rate/Rate.vue");
  writeFileSync(
    file,
    '<script setup lang="ts">\nimport { ThumbsUp, ThumbsDown } from "@lucide/vue";\n</script>\n',
  );
  const script = fileURLToPath(new URL("../../scripts/gen-icons.ts", import.meta.url));
  execFileSync(process.execPath, [script, dir]);

  expect(readFileSync(file, "utf8")).toContain('import { ThumbsUp, ThumbsDown } from "../icons";');
  const icons = readFileSync(path.join(dir, "src/ui/icons.ts"), "utf8");
  expect(icons.match(/^import .+$/gm)).toEqual([
    'import { h, mergeProps, type FunctionalComponent, type SVGAttributes } from "vue";',
  ]);
  expect(icons).toMatch(/^function createIcon\(/m);
  expect(icons).not.toMatch(/^export (function|type|\{ createIcon)/m);
  expect(icons.match(/^export interface .+$/gm)).toEqual([
    "export interface IconProps extends SVGAttributes {",
  ]);
  expect(icons).toMatch(/^export const ThumbsDown = createIcon\("thumbs-down", /m);
  expect(icons).toMatch(/^export const ThumbsUp = createIcon\("thumbs-up", /m);
});
