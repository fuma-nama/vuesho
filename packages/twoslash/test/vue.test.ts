import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vitest";
import type { TwoslashNode } from "../src/notations";
import { createTwoslasher } from "../src/twoslasher";

const twoslasher = createTwoslasher({
  cwd: fileURLToPath(new URL("./fixtures/", import.meta.url)),
});

const at = (code: string, node: TwoslashNode) => code.slice(node.start, node.start + node.length);

test("the names of the template of a Vue file show their types, at their place in the file", () => {
  const code = [
    '<script setup lang="ts">',
    "import { ref } from 'vue';",
    "const count = ref(0);",
    "defineProps<{ title: string }>();",
    "</script>",
    "",
    "<template>",
    '  <button @click="count++">{{ count }} {{ title }}</button>',
    "</template>",
  ].join("\n");
  const result = twoslasher(code, "vue");

  expect(result.code).toBe(code);
  const template = result.nodes.filter((node) => node.type === "hover" && node.line === 7);
  expect(
    template.map((node) => [at(code, node), node.character, "text" in node && node.text]),
  ).toEqual([
    ["button", 3, "(property) button: ButtonHTMLAttributes & ReservedProps"],
    ["click", 11, "(property) onClick?: ((payload: PointerEvent) => void) | undefined"],
    ["count", 18, "const count: Ref<number, number>"],
    ["count", 30, "const count: Ref<number, number>"],
    ["title", 42, "(property) title: string"],
    ["button", 52, "(property) button: ButtonHTMLAttributes & ReservedProps"],
  ]);
  expect(result.nodes.some((node) => "text" in node && node.text?.includes("__VLS_"))).toBe(false);
});

test("an error of the template is at its place in the file", () => {
  const code = [
    '<script setup lang="ts">',
    "// @errors: 2339",
    "const count = 1;",
    "</script>",
    "",
    "<template>",
    "  <p>{{ count.foo }}</p>",
    "</template>",
  ].join("\n");
  const result = twoslasher(code, "vue");
  const [error] = result.nodes.filter((node) => node.type === "error");

  expect(at(result.code, error!)).toBe("foo");
  expect(error).toMatchObject({ line: 5, code: 2339 });
});

test("`@vue-expect-error` hides the errors of its element, and an unused one is an error", () => {
  const code = [
    '<script setup lang="ts">',
    "// @errors: 2578",
    "defineProps<{ title: string }>();",
    "</script>",
    "",
    "<template>",
    "  <!-- @vue-expect-error -->",
    '  <p :title="missing" />',
    "  <!-- @vue-expect-error -->",
    "  <p />",
    "</template>",
  ].join("\n");
  const errors = twoslasher(code, "vue").nodes.filter((node) => node.type === "error");

  expect(errors.map((node) => [node.line, "code" in node && node.code])).toEqual([[7, 2578]]);
});

test("completions of a Vue file", () => {
  const code = [
    '<script setup lang="ts">',
    "// @noErrors",
    "const count = 1;",
    "count.toFix",
    "//         ^|",
    "</script>",
  ].join("\n");
  const [completion] = twoslasher(code, "vue").nodes.filter((node) => node.type === "completion");

  expect(completion).toMatchObject({
    completionsPrefix: "toFix",
    completions: [{ name: "toFixed", kind: "method" }],
  });
});

test("a file of the block imports a Vue file of it", () => {
  const code = [
    "// @filename: Counter.vue",
    '<script setup lang="ts">',
    "defineProps<{ start: number }>();",
    "</script>",
    "// @filename: index.ts",
    "import Counter from './Counter.vue';",
    "Counter;",
  ].join("\n");
  const hovers = twoslasher(code, "ts").nodes.filter(
    (node) => node.type === "hover" && at(code, node) === "Counter",
  );

  expect(hovers.at(-1)).toMatchObject({
    text: expect.stringContaining("DefineComponent<"),
  });
});

const empty = mkdtempSync(path.join(tmpdir(), "vuesho-twoslash-"));
afterAll(() => rmSync(empty, { recursive: true, force: true }));

test("a Vue file without `@vue/content-mapper` fails its block, with the fix", () => {
  const isolated = createTwoslasher({ cwd: empty });
  expect(() => isolated("<template><p /></template>", "vue")).toThrow(
    /Missing @vue\/content-mapper[\s\S]*npm i -D @vue\/content-mapper@4\.0\.0-alpha\.13`/,
  );
});
