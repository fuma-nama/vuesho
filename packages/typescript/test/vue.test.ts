import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { writeProject } from "@vuesho/testing/project";
import { createGenerator } from "../src";
import { getFilesRead } from "../src/generator";

const fixtures = path.join(import.meta.dirname, "fixtures");
const vue = path.join(fixtures, "vue");
const generator = createGenerator({ tsconfigPath: path.join(fixtures, "tsconfig.json") });
const table = (
  file: string,
  name?: string,
  options?: Parameters<typeof generator.generateTypeTable>[1],
) => generator.generateTypeTable({ path: path.join(vue, file), name }, options);

test("script setup with type props and `withDefaults()`, without `@internal` and the props of every component", () => {
  expect(table("Button.vue")).toMatchInlineSnapshot(`
    [
      {
        "description": undefined,
        "entries": [
          {
            "deprecated": false,
            "description": "The size of the button.",
            "name": "size",
            "required": false,
            "simplifiedType": "union",
            "tags": [
              {
                "name": "default",
                "text": ""md"",
              },
            ],
            "type": "Size | undefined",
          },
          {
            "deprecated": true,
            "description": "",
            "name": "disabled",
            "required": false,
            "simplifiedType": "boolean",
            "tags": [
              {
                "name": "deprecated",
                "text": "use \`inert\`",
              },
            ],
            "type": "boolean | undefined",
          },
          {
            "deprecated": false,
            "description": "",
            "name": "label",
            "required": true,
            "simplifiedType": "string",
            "tags": [],
            "type": "string",
          },
        ],
        "id": "Button.vue-default",
        "name": "Button",
      },
    ]
  `);
});

test("runtime props, and a named export of the Options API", () => {
  expect(table("Runtime.vue")[0]!.entries).toMatchInlineSnapshot(`
    [
      {
        "deprecated": false,
        "description": "",
        "name": "count",
        "required": false,
        "simplifiedType": "number",
        "tags": [
          {
            "name": "default",
            "text": "1",
          },
        ],
        "type": "number | undefined",
      },
      {
        "deprecated": false,
        "description": "The title.",
        "name": "title",
        "required": true,
        "simplifiedType": "string",
        "tags": [],
        "type": "string",
      },
    ]
  `);
  expect(table("Options.vue")[0]!.entries.map((entry) => entry.name)).toEqual(["items"]);
  const [item] = table("Options.vue", "Item");
  expect(item).toMatchObject({
    id: "Options.vue-Item",
    name: "Item",
    entries: [{ name: "text", required: true }],
  });
});

test("the defaults of a destructure of `defineProps()`", () => {
  expect(table("Destructured.vue")[0]!.entries.map(({ name, tags }) => [name, tags])).toEqual([
    ["size", [{ name: "default", text: '"md"' }]],
    ["count", [{ name: "default", text: "1" }]],
  ]);
});

test("`allowInternal`, `transform` and `typeSimplifier` apply to a component", () => {
  const [doc] = table("Button.vue", undefined, {
    allowInternal: true,
    transform(entry, _, symbol) {
      entry.description = `${symbol.name}: ${entry.description}`;
    },
    typeSimplifier: { override: ({ type, checker }) => checker.typeToString(type) },
  });
  expect(doc!.entries.map((entry) => entry.name)).toContain("secret");
  expect(doc!.entries.find((entry) => entry.name === "size")).toMatchObject({
    description: "size: The size of the button.",
    simplifiedType: "Size | undefined",
  });
});

test("the links of the JSDoc of a prop are as in a TypeScript file", () => {
  expect(table("Linked.vue")[0]!.entries[0]).toMatchObject({
    description: "Like Other, see the docs (https://vuesho.dev).",
    tags: [{ name: "see", text: "the other" }],
  });
});

describe("problems", () => {
  test("`type` with a `.vue` file, and an export that isn't there or is no component", () => {
    expect(() =>
      generator.generateTypeTable({ path: path.join(vue, "Button.vue"), type: "{ a: 1 }" }),
    ).toThrow("`type` isn't read there");
    expect(() => table("Button.vue", "Nope")).toThrow("Nope");
    expect(() => table("Button.vue", "ButtonProps")).toThrow("`ButtonProps` of");
  });

  test("a config without a content mapper of `.vue` fails, naming the fix", () => {
    const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-vue-")));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(path.join(dir, "tsconfig.json"), JSON.stringify({ include: ["*"] }));
    expect(() =>
      createGenerator({ tsconfigPath: path.join(dir, "tsconfig.json") }).generateTypeTable({
        path: path.join(vue, "Button.vue"),
      }),
    ).toThrow("list the content mapper of its files in `contentMappers` of the config");
  });
});

test("a component that imports a module TypeScript can't find fails, rather than giving props of `any`", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "vuesho-vue-")), "Aliased.vue");
  onTestFinished(() => rmSync(path.dirname(file), { recursive: true, force: true }));
  writeFileSync(
    file,
    [
      '<script setup lang="ts">',
      'import type { Size } from "@/types";',
      "defineProps<{ size: Size }>();",
      "</script>",
    ].join("\n"),
  );
  const config = path.relative(process.cwd(), path.join(fixtures, "tsconfig.json"));
  expect(() => generator.generateTypeTable({ path: file })).toThrow(
    `Aliased.vue\` imports a module that TypeScript can't find with \`${config}\`: Cannot find module '@/types'`,
  );
});

test("the program holds the component and the declaration files of the config, like `env.d.ts`", async () => {
  const dir = await writeProject(
    {
      "tsconfig.json": JSON.stringify({
        compilerOptions: { module: "ESNext", moduleResolution: "bundler", strict: true, types: [] },
        contentMappers: [{ package: "@vue/content-mapper" }],
        include: ["*"],
      }),
      "env.d.ts": 'declare module "*.svg" {\n  const src: string;\n  export default src;\n}\n',
      "other.ts": "export const other = 1;\n",
      "Logo.vue": [
        '<script setup lang="ts">',
        'import icon from "./logo.svg";',
        "defineProps<{ size: number }>();",
        "</script>",
        '<template><img :src="icon" :width="size" /></template>',
      ].join("\n"),
    },
    undefined,
    ["@vue/content-mapper", "typescript"],
  );
  const docs = createGenerator({ tsconfigPath: path.join(dir, "tsconfig.json") }).generateTypeTable(
    { path: path.join(dir, "Logo.vue") },
  );
  expect(docs[0]!.entries.map((entry) => entry.name)).toEqual(["size"]);
  expect(getFilesRead(docs)).not.toContain(path.join(dir, "other.ts"));
});
