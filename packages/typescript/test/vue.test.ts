import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { createGenerator } from "../src";
import { getFilesRead } from "../src/generator";

// A `.vue` file is read by `vue-component-meta`: the table of the props of its default export, or of an export `name`.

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
            "simplifiedType": "union",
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

test("the inline links of the JSDoc of a prop are Markdown, as in a TypeScript file", () => {
  expect(table("Linked.vue")[0]!.entries[0]).toMatchObject({
    description: "Like `Other`, see [the docs](https://vuesho.dev).",
    tags: [{ name: "see", text: "the other" }],
  });
});

describe("problems", () => {
  test("`type` with a `.vue` file, and an export that isn't there", () => {
    expect(() =>
      generator.generateTypeTable({ path: path.join(vue, "Button.vue"), type: "{ a: 1 }" }),
    ).toThrow("`type` isn't read there");
    expect(() => table("Button.vue", "Nope")).toThrow("Nope");
  });
});

test("a component that imports a module TypeScript can't find fails, rather than giving props of `any`", () => {
  // The file is temporary, since a file of the fixtures with this import would fail the type check of the package.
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
  // The config is named from the working folder, the root of the site.
  const config = path.relative(process.cwd(), path.join(fixtures, "tsconfig.json"));
  expect(() => generator.generateTypeTable({ path: file })).toThrow(
    `Aliased.vue\` imports a module that TypeScript can't find with \`${config}\`: Cannot find module '@/types'`,
  );
});

test("the program holds the component and the declaration files of the config, like `env.d.ts`", () => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-vue-")));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  // The project is in the temporary folder, so it finds `vue` in the package's `node_modules`.
  const modules = path.join(import.meta.dirname, "../node_modules/*");
  const compilerOptions = {
    module: "ESNext",
    moduleResolution: "bundler",
    strict: true,
    types: [],
    paths: { "*": [modules] },
  };
  writeFileSync(
    path.join(dir, "tsconfig.json"),
    JSON.stringify({ compilerOptions, include: ["*"] }),
  );
  writeFileSync(
    path.join(dir, "env.d.ts"),
    'declare module "*.svg" {\n  const src: string;\n  export default src;\n}\n',
  );
  writeFileSync(path.join(dir, "other.ts"), "export const other = 1;\n");
  writeFileSync(
    path.join(dir, "Logo.vue"),
    [
      '<script setup lang="ts">',
      'import icon from "./logo.svg";',
      "defineProps<{ size: number }>();",
      "</script>",
      '<template><img :src="icon" :width="size" /></template>',
    ].join("\n"),
  );
  const docs = createGenerator({ tsconfigPath: path.join(dir, "tsconfig.json") }).generateTypeTable(
    {
      path: path.join(dir, "Logo.vue"),
    },
  );
  expect(docs[0]!.entries.map((entry) => entry.name)).toEqual(["size"]);
  // Another file of the project isn't read, so its edit doesn't compile the page again.
  expect(getFilesRead(docs)).not.toContain(path.join(dir, "other.ts"));
});
