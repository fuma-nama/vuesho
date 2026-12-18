import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, test, vi } from "vitest";
import { createGenerator, generatorFileCache } from "../src";
import type { GeneratorCache } from "../src/generator/cache";
import { createProject } from "../src/generator/project";

vi.mock("../src/generator/project", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/generator/project")>();
  return { ...original, createProject: vi.fn(original.createProject) };
});

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const tsconfigPath = path.join(fixtures, "tsconfig.json");
const tmp = mkdtempSync(path.join(tmpdir(), "vuesho-generator-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const generator = createGenerator({ tsconfigPath });
function one(
  content: string,
  name: string,
  options?: Parameters<typeof generator.generateTypeTable>[1],
) {
  const file = path.join(mkdtempSync(path.join(tmp, "one-")), "index.ts");
  writeFileSync(file, content);
  return generator.generateTypeTable({ path: file, name }, options);
}

test("the exports of the fixtures of fumadocs-typescript", async () => {
  const file = path.join(fixtures, "test.ts");
  const result = ["Test1", "Test2", "Test3", "Test4"].flatMap((name) =>
    generator.generateTypeTable({ path: file, name }),
  );
  await expect(`${JSON.stringify(result, null, 2)}\n`).toMatchFileSnapshot(
    "./fixtures/test.output.json",
  );
});

test("a class without its private members, and an interface with a property named `#name`", () => {
  const out = one(
    `export class MyClass {
      #name: string;
      private test: string;
      age: number;
      constructor(name: string) { this.#name = name; this.test = name; this.age = 1; }
    }
    export interface MyInterface { "#name": string; age: number }`,
    "MyClass",
  );
  expect(out[0]!.entries.map((entry) => entry.name)).toEqual(["test", "age"]);
  expect(out[0]!.id).toBe("index.ts-MyClass");
  expect(
    one(
      `export interface MyInterface { "#name": string; age: number }`,
      "MyInterface",
    )[0]!.entries.map((entry) => entry.name),
  ).toEqual(["#name", "age"]);
});

test("a property of a unique symbol has no row", () => {
  const [doc] = one(
    `declare const marker: unique symbol;
    export interface WithSymbol {
      [marker]: string;
      /** A regular field. */
      name: string;
    }`,
    "WithSymbol",
  );
  expect(doc!.entries.map((entry) => entry.name)).toEqual(["name"]);
});

test("the properties of a module that re-exports declarations have their JSDoc", () => {
  const dir = mkdtempSync(path.join(tmp, "reexport-"));
  writeFileSync(
    path.join(dir, "impl.ts"),
    `/**
     * Greets a user by name.
     * @deprecated Use \`welcome\` instead.
     */
    export function greet(name: string): string {
      return name;
    }
    /** The default greeting prefix. */
    export const prefix = "Hello";
`,
  );
  writeFileSync(path.join(dir, "barrel.ts"), `export { greet, prefix } from "./impl";\n`);
  const consumer = path.join(dir, "consumer.ts");
  writeFileSync(consumer, `export type Barrel = typeof import("./barrel");\n`);
  const [doc] = generator.generateTypeTable({ path: consumer, name: "Barrel" });
  expect(doc!.entries).toMatchObject([
    { name: "greet", description: "Greets a user by name.", deprecated: true },
    { name: "prefix", description: "The default greeting prefix.", deprecated: false },
  ]);
});

test("a description has the links of a doc comment as TypeScript writes them, and a tag has them as Markdown", () => {
  const [doc] = one(
    `/** Options, see {@link Other}. */
    export interface Options {
      /**
       * Uses {@link Other}, {@linkcode Other}, {@linkplain Other the other}, {@link Other | piped},
       * {@link https://vuesho.dev}, {@link https://vuesho.dev | the docs} and {@linkcode https://vuesho.dev code}.
       * @returns the {@linkcode Missing}
       * @see {@link Missing its text}
       */
      run: () => void;
    }
    interface Other {}`,
    "Options",
  );
  expect(doc!.description).toBe("Options, see Other.");
  expect(doc!.entries[0]).toMatchObject({
    description:
      "Uses Other, Other, the other, piped,\nhttps://vuesho.dev, the docs (https://vuesho.dev) and code (https://vuesho.dev).",
    tags: [
      { name: "returns", text: "the `Missing`" },
      { name: "see", text: "its text" },
    ],
  });
  const [linked] = one(
    `export interface Linked {
      /** @see {@link https://vuesho.dev | the docs} and {@linkcode https://vuesho.dev code} */
      a: string;
    }`,
    "Linked",
  );
  expect(linked!.entries[0]!.tags).toEqual([
    { name: "see", text: "[the docs](https://vuesho.dev) and [`code`](https://vuesho.dev)" },
  ]);
});

test("a property keeps the doc comment and tags of every declaration of it and of the one it inherits", () => {
  const source = `interface Base {
      /**
       * The size.
       * @defaultValue 1
       */
      size?: number;
    }
    export interface Child extends Base {
      size?: number;
    }
    export class Parent {
      /** From the parent. @deprecated use \`kind\` */
      mode = 1;
    }
    export class Kid extends Parent {
      mode = 2;
    }
    export interface Merged {
      merged: string;
    }
    export interface Merged {
      /** The merged one. @remarks \`Short\` */
      merged: string;
    }`;
  const entry = (name: string) => one(source, name)[0]!.entries[0]!;
  expect(entry("Child")).toMatchObject({
    description: "The size.",
    tags: [{ name: "defaultValue", text: "1" }],
  });
  expect(entry("Kid")).toMatchObject({
    description: "From the parent.",
    deprecated: true,
    tags: [{ name: "deprecated", text: "use `kind`" }],
  });
  expect(entry("Merged")).toMatchObject({
    description: "The merged one.",
    simplifiedType: "Short",
  });
});

describe("tags", () => {
  const source = `
    export interface Options {
      /**
       * The mode, see {@link Other}.
       * @default "a"
       * @deprecated use \`kind\`
       */
      mode?: "a" | "b";
      /** @defaultValue 1 */
      size?: number;
      /**
       * Called on change.
       * @param value - the new value
       * @param old
       * @returns whether it is kept
       */
      onChange: (value: string, old: string) => boolean;
      /** @remarks \`Mode\` the short type */
      kind: "x" | "y";
      /**
       * @fumadocsType \`Kind\`
       * @fumadocsHref #kind
       */
      other: string;
      /** @internal */
      secret: string;
    }
    interface Other {}`;

  test("each entry with its tags, its description and its types", () => {
    const [doc] = one(source, "Options");
    expect(doc!.entries).toMatchInlineSnapshot(`
      [
        {
          "deprecated": true,
          "description": "The mode, see Other.",
          "name": "mode",
          "required": false,
          "simplifiedType": "union",
          "tags": [
            {
              "name": "default",
              "text": ""a"",
            },
            {
              "name": "deprecated",
              "text": "use \`kind\`",
            },
          ],
          "type": ""a" | "b" | undefined",
        },
        {
          "deprecated": false,
          "description": "",
          "name": "size",
          "required": false,
          "simplifiedType": "number",
          "tags": [
            {
              "name": "defaultValue",
              "text": "1",
            },
          ],
          "type": "number | undefined",
        },
        {
          "deprecated": false,
          "description": "Called on change.",
          "name": "onChange",
          "required": true,
          "simplifiedType": "function",
          "tags": [
            {
              "name": "param",
              "text": "value - the new value",
            },
            {
              "name": "param",
              "text": "old",
            },
            {
              "name": "returns",
              "text": "whether it is kept",
            },
          ],
          "type": "(value: string, old: string) => boolean",
        },
        {
          "deprecated": false,
          "description": "",
          "name": "kind",
          "required": true,
          "simplifiedType": "Mode",
          "tags": [
            {
              "name": "remarks",
              "text": "\`Mode\` the short type",
            },
          ],
          "type": ""x" | "y"",
        },
        {
          "deprecated": false,
          "description": "",
          "name": "other",
          "required": true,
          "simplifiedType": "string",
          "tags": [
            {
              "name": "fumadocsType",
              "text": "\`Kind\`",
            },
            {
              "name": "fumadocsHref",
              "text": "#kind",
            },
          ],
          "type": "Kind",
          "typeHref": "#kind",
        },
      ]
    `);
  });

  test("`allowInternal` keeps an entry with `@internal`, and `transform` changes each entry", () => {
    const [doc] = one(source, "Options", {
      allowInternal: true,
      transform(entry, type) {
        entry.description = `${entry.description}|${this.checker.typeToString(type)}`;
      },
    });
    expect(doc!.entries.map((entry) => entry.name)).toContain("secret");
    expect(doc!.entries.find((entry) => entry.name === "secret")!.description).toBe("|string");
  });

  test("`typeSimplifier` writes the short types", () => {
    const [doc] = one(source, "Options", {
      typeSimplifier: {
        override: ({ type, checker }) =>
          type.isUnionType() ? checker.typeToString(type) : undefined,
      },
    });
    expect(doc!.entries.find((entry) => entry.name === "mode")!.simplifiedType).toBe(
      '"a" | "b" | undefined',
    );
  });
});

test("the short forms of types", () => {
  const [doc] = generator.generateTypeTable({
    type: `class MyClass {}
    export type Forms = {
      x: string | number | null;
      y: { a: number } | (() => void);
      z: Array<string>;
      w: [string, number, "test", false];
      v: any;
      r: MyClass | undefined | null;
      f: () => void;
      o: { a: 1 };
      i: { a: 1 } & { b: 2 };
      open: boolean;
      enabled?: boolean;
      flag: boolean | null;
    };`,
    name: "Forms",
  });
  expect(doc!.entries.map((entry) => `${entry.name}: ${entry.simplifiedType}`)).toEqual([
    "x: union",
    "y: union",
    "z: array",
    "w: tuple",
    "v: any",
    "r: union",
    "f: function",
    "o: object",
    "i: object",
    "open: boolean",
    "enabled: boolean",
    "flag: union",
  ]);
});

describe("type tables", () => {
  test("a type on one line is the export `$Fumadocs`, or the one of `name`, whose id is that of Fumadocs", () => {
    expect(generator.generateTypeTable({ type: "{ hello: string }" })[0]).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f]{8}$/),
      name: "$Fumadocs",
      entries: [{ name: "hello", type: "string" }],
    });
    expect(generator.generateTypeTable({ type: "{ a: 1 }", name: "A" })[0]).toMatchObject({
      id: "temp.ts-A",
      name: "A",
    });
  });

  test("a type on several lines is code after the file, which exports `name`", () => {
    const [doc] = generator.generateTypeTable({
      path: path.join(fixtures, "test.ts"),
      type: "type Own = { own: Test1 };\nexport type Both = Own & Test1;",
      name: "Both",
    });
    expect(doc!.entries.map((entry) => entry.name)).toEqual(["own", "name", "age"]);
  });

  test("a type that TypeScript doesn't accept fails, rather than giving a table without rows", () => {
    expect(() => generator.generateTypeTable({ type: "Missing" })).toThrow(
      "`type` doesn't type-check: Cannot find name 'Missing'.",
    );
    const file = path.join(fixtures, "test.ts");
    expect(() => generator.generateTypeTable({ path: file, type: "Pick<Test1, 'nope'>" })).toThrow(
      `at the end of \`${path.relative(process.cwd(), file)}\``,
    );
    const strict = path.join(tmp, "tsconfig.unused.json");
    writeFileSync(
      strict,
      JSON.stringify({ extends: tsconfigPath, compilerOptions: { noUnusedLocals: true } }),
    );
    const [doc] = createGenerator({ tsconfigPath: strict }).generateTypeTable({
      type: "type Unused = 1;\nexport type A = { a: 1 };",
      name: "A",
    });
    expect(doc!.entries.map((entry) => entry.name)).toEqual(["a"]);
  });

  test("a name that is no export fails", () => {
    expect(() =>
      generator.generateTypeTable({ path: path.join(fixtures, "test.ts"), name: "Nope" }),
    ).toThrow("`Nope` is no export of");
  });
});

describe("the cache", () => {
  const memory = (): GeneratorCache & { map: Map<string, unknown> } => {
    const map = new Map<string, unknown>();
    return { map, read: (key) => map.get(key), write: (key, value) => void map.set(key, value) };
  };

  test("a result is read from the cache until a file it read changes", () => {
    const dir = mkdtempSync(path.join(tmp, "cache-"));
    writeFileSync(
      path.join(dir, "a.ts"),
      'import type { B } from "./b";\nexport interface A { b: B }\n',
    );
    writeFileSync(path.join(dir, "b.ts"), "export type B = string;\n");
    const cache = memory();
    const cached = createGenerator({ tsconfigPath, cache });
    const generate = () => cached.generateTypeTable({ path: path.join(dir, "a.ts"), name: "A" });
    expect(generate()[0]!.entries[0]!.type).toBe("string");
    expect(cache.map.size).toBe(1);
    expect(generate()).toBe(generate());
    writeFileSync(path.join(dir, "b.ts"), "export type B = number;\n");
    expect(generate()[0]!.entries[0]!.type).toBe("number");
  });

  test("the file system cache is in `node_modules/.vuesho/typescript` of the root of the site", () => {
    const cwd = process.cwd();
    const root = mkdtempSync(path.join(tmp, "project-"));
    process.chdir(root);
    try {
      const cache = generatorFileCache();
      expect(cache.read("key")).toBeUndefined();
      cache.write("key", { a: 1 });
      expect(generatorFileCache().read("key")).toEqual({ a: 1 });
    } finally {
      process.chdir(cwd);
    }
    expect(readdirSync(path.join(root, "node_modules/.vuesho/typescript"))).toEqual([
      expect.stringMatching(/^[0-9a-f]{16}\.json$/),
    ]);
  });

  test("a second build reads a result from the file system cache until a file it read changes", () => {
    const dir = mkdtempSync(path.join(tmp, "cache-"));
    const folder = path.join(dir, "cache");
    writeFileSync(
      path.join(dir, "a.ts"),
      'import type { B } from "./b";\nexport interface A { b: B }\n',
    );
    writeFileSync(path.join(dir, "b.ts"), "export type B = string;\n");
    const spy = vi.mocked(createProject);
    const build = () => {
      spy.mockClear();
      const own = createGenerator({ tsconfigPath, cache: generatorFileCache({ dir: folder }) });
      const [doc] = own.generateTypeTable({ path: path.join(dir, "a.ts"), name: "A" });
      return { type: doc!.entries[0]!.type, ran: spy.mock.calls.length > 0 };
    };

    expect(build()).toEqual({ type: "string", ran: true });
    expect(readdirSync(folder)).toHaveLength(1);
    expect(build()).toEqual({ type: "string", ran: false });
    writeFileSync(path.join(dir, "b.ts"), "export type B = number;\n");
    expect(build()).toEqual({ type: "number", ran: true });
    expect(build()).toEqual({ type: "number", ran: false });
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      expect(build()).toEqual({ type: "number", ran: false });
      writeFileSync(path.join(dir, "b.ts"), "export type B = boolean;\n");
      expect(build()).toEqual({ type: "boolean", ran: true });
    } finally {
      process.env.NODE_ENV = env;
    }
  });
});

describe("the program", () => {
  afterEach(() => void vi.useRealTimers());

  test("is released once no table comes for a second", () => {
    vi.useFakeTimers();
    const spy = vi.mocked(createProject);
    spy.mockClear();
    const own = createGenerator({ tsconfigPath });
    const generate = () => own.generateTypeTable({ type: "{ a: 1 }" });
    generate();
    generate();
    vi.advanceTimersByTime(999);
    generate();
    expect(spy).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    generate();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
