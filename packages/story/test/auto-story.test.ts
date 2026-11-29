import path from "node:path";
import { parse } from "@ungap/structured-clone/json";
import { describe, expect, test } from "vitest";
import { buildPage, compilePage, MarkdownError, type MarkdownOptions } from "@vuesho/testing/pages";
import { storyPlugin } from "../src";
import type { GeneratedControls } from "../src/client/types";
import type { ObjectNode } from "../src/type-tree";
import { notice } from "./fixtures/notice";

// `<auto-story>` of a page renders `Story` of the components module, with the component it names and the controls of
// the component's props and slots, made from their types when the page compiles.

const fixtures = path.join(import.meta.dirname, "fixtures");
const pages = path.join(fixtures, "pages");
// `Story` of the package, and one that renders what it receives.
const components = path.join(fixtures, "components.ts");
const standIn = path.join(fixtures, "stand-in.ts");

async function syntaxOf(options: Parameters<typeof storyPlugin>[0]): Promise<MarkdownOptions> {
  const { markdownItPlugins } = await storyPlugin(options).markdown!();
  return { markdownItPlugins };
}
const syntax = await syntaxOf({ tsconfigPath: path.join(fixtures, "tsconfig.json") });

const page = (source: string, options = syntax, ui = standIn) => ({
  source,
  dir: pages,
  components: ui,
  options,
});

const decode = (text: string) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/**
 * The story of a page as the server renders it: the attributes `Story` receives, the name of its component, and the
 * controls it was generated.
 */
async function render(source: string, options = syntax) {
  const result = await buildPage(page(source, options));
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  const { html } = result.pages[0]!;
  const story = /^<div data-c="Story"([^>]*)>/.exec(html)?.[1] ?? "";
  const attribute = (name: string) => {
    const value = new RegExp(` ${name}="([^"]*)"`).exec(story)?.[1];
    return value === undefined ? undefined : decode(value);
  };
  const generated = attribute("data-generated");
  const read = generated === undefined ? undefined : (parse(generated) as GeneratedControls);
  return {
    story,
    component: attribute("data-component"),
    generated,
    controls: read?.controls,
    keys: read?.keys,
    attributes: read?.attributes,
  };
}

/** the problems of a page, as `code@file:line: message` */
async function problems(source: string): Promise<string[]> {
  try {
    await compilePage(page(source));
    return [];
  } catch (error) {
    if (!(error instanceof MarkdownError)) throw error;
    return error.diagnostics.map(
      (item) => `${item.code}@${path.basename(item.file)}:${item.line}: ${item.message}`,
    );
  }
}

describe("controls", () => {
  test("the props of a component of a `.vue` file and its slots, without the props every component has", async () => {
    const source = '<auto-story path="../components/Button.vue" display-name="Button" />\n';
    const { component, story, controls, keys } = await render(source);
    expect(component).toBe("Button");
    expect(story).toMatch(/^ display-name="Button" data-component/);
    expect(controls).toMatchInlineSnapshot(`
      {
        "properties": [
          {
            "name": "label",
            "required": true,
            "type": {
              "type": "string",
            },
          },
          {
            "name": "size",
            "required": false,
            "type": {
              "members": [
                {
                  "label": ""md"",
                  "value": "md",
                },
                {
                  "label": ""sm"",
                  "value": "sm",
                },
                {
                  "label": ""lg"",
                  "value": "lg",
                },
              ],
              "type": "enum",
            },
          },
          {
            "name": "count",
            "required": false,
            "type": {
              "type": "number",
            },
          },
          {
            "name": "disabled",
            "required": false,
            "type": {
              "type": "boolean",
            },
          },
          {
            "name": "tone",
            "required": false,
            "type": {
              "members": [
                {
                  "label": ""info"",
                  "value": "info",
                },
                {
                  "label": ""warn"",
                  "value": "warn",
                },
              ],
              "type": "enum",
            },
          },
          {
            "name": "tags",
            "required": false,
            "type": {
              "elementType": {
                "type": "string",
              },
              "type": "array",
            },
          },
          {
            "name": "meta",
            "required": false,
            "type": {
              "properties": [
                {
                  "name": "id",
                  "required": true,
                  "type": {
                    "type": "number",
                  },
                },
                {
                  "name": "note",
                  "required": false,
                  "type": {
                    "type": "string",
                  },
                },
              ],
              "type": "object",
            },
          },
          {
            "name": "since",
            "required": false,
            "type": {
              "type": "date",
            },
          },
          {
            "name": "#icon",
            "required": false,
            "type": {
              "type": "string",
            },
          },
          {
            "name": "#default",
            "required": false,
            "type": {
              "type": "string",
            },
          },
        ],
        "type": "object",
      }
    `);
    // The keys of the arguments: the props, with a control or not, the listeners of the events and the slots.
    expect(keys).toEqual([
      "label",
      "size",
      "count",
      "disabled",
      "tone",
      "tags",
      "meta",
      "since",
      "onPick",
      "onClick",
      "#icon",
      "#default",
    ]);
    // An edit of the component or of a type it imports compiles the page again in development, and an edit of another
    // file of the project doesn't.
    const dependencies = [...(await compilePage(page(source))).dependencies.keys()];
    expect(dependencies).toEqual(
      expect.arrayContaining([
        path.join(fixtures, "components/Button.vue"),
        path.join(fixtures, "components/types.ts"),
      ]),
    );
    expect(dependencies).not.toContain(path.join(fixtures, "components/Notice.vue"));
  });

  test("a recursive type is a tree with a cycle, which the page receives whole", async () => {
    const { controls } = await render('<auto-story path="../components/Tree.vue" />\n');
    const items = controls!.properties[0]!.type;
    expect(items.type).toBe("array");
    const item = (items as { elementType: ObjectNode }).elementType;
    expect(item.properties.map((property) => property.name)).toEqual(["label", "children"]);
    expect((item.properties[1]!.type as { elementType: unknown }).elementType).toBe(item);
  });

  test("an export of a TypeScript file, named relative to the file that includes it", async () => {
    const { component, controls } = await render("<include>./nested/included.md</include>\n");
    expect(component).toBe("Widget");
    expect(controls!.properties).toEqual([
      { name: "open", type: { type: "boolean" }, required: false },
      { name: "title", type: { type: "string" }, required: true },
    ]);
  });

  test("a component of a package, by its specifier, whose story's arguments take the attributes of its element", async () => {
    const { component, controls, keys, attributes } = await render(
      '<auto-story path="vuesho/ui/components/callout" name="Callout" />\n',
    );
    expect(component).toBe("Callout");
    // `icon` is a prop of `CalloutContainer`, which `Callout` passes on, while the attributes of its `<div>`, like `id`, have
    // no control.
    expect(controls!.properties.map((property) => property.name)).toEqual([
      "title",
      "type",
      "icon",
      "#icon",
      "#title",
      "#default",
    ]);
    expect(keys).not.toContain("id");
    expect(attributes).toContain("id");
    // The page renders the story of the package with arguments of the element.
    const story = (args: string) =>
      buildPage(
        page(
          `<auto-story path="vuesho/ui/components/callout" name="Callout" :args="${args}" />\n`,
          syntax,
          components,
        ),
      );
    expect(await story("{ initial: { title: 'Note', id: 'note' } }")).toMatchObject({
      pages: [{ html: expect.stringMatching(/<div class="flex gap-2 my-4[^>]* id="note">/) }],
    });
    await expect(story("{ initial: { idd: 'note' } }")).rejects.toThrow(
      "use one of `title`, `type`, `icon`, `#icon`, `#title`, `#default`, `class`, `style`, or an attribute of its element, like `id`.",
    );
  });

  test("the controls and the keys of the component that the tests of the panel use", async () => {
    const { controls, keys, attributes } = await render(
      '<auto-story path="../components/Notice.vue" />\n',
    );
    expect({ controls, keys, attributes }).toEqual(notice);
  });

  test("a story with `frame` imports its component, which a lazy component keeps off the page", async () => {
    const { component, story, controls } = await render(
      '<auto-story path="../components/lazy.ts" name="LazyButton" :frame="{ src: \'/story/button\' }" />\n',
    );
    expect(component).toBe("LazyButton");
    expect(story).toMatch(
      /^ frame="\{&quot;src&quot;:&quot;\/story\/button&quot;\}" data-component/,
    );
    // The controls are those of the component the lazy one loads.
    expect(controls).toEqual(
      (await render('<auto-story path="../components/Button.vue" />\n')).controls,
    );
  });

  test("`tsconfigPath` names the config whose aliases the component's types use", async () => {
    const source = '<auto-story path="../app/src/Badge.vue" />\n';
    // The `tsconfig.json` of the project only references the config of the app, so the alias of a type isn't found, and
    // the page fails rather than show the prop without a control.
    const referencing = await syntaxOf({
      tsconfigPath: path.join(fixtures, "app/tsconfig.json"),
    });
    // The files are named from the working folder, the root of the site.
    const [badge, config] = ["app/src/Badge.vue", "app/tsconfig.json"].map((file) =>
      path.relative(process.cwd(), path.join(fixtures, file)),
    );
    await expect(compilePage(page(source, referencing))).rejects.toThrow(
      `\`<auto-story>\` fails: \`${badge}\` imports a module that TypeScript can't find with \`${config}\`: Cannot find module '@/variant' or its corresponding type declarations. Set \`tsconfigPath\` of \`storyPlugin()\` to the config that finds it, like \`tsconfig.app.json\`.`,
    );
    const app = await syntaxOf({ tsconfigPath: path.join(fixtures, "app/tsconfig.app.json") });
    expect((await render(source, app)).controls!.properties).toEqual([
      {
        name: "variant",
        type: {
          type: "enum",
          members: [
            { label: '"solid"', value: "solid" },
            { label: '"outline"', value: "outline" },
          ],
        },
        required: true,
      },
    ]);
  });
});

test("the declaration files of the config declare the modules a component imports, like `env.d.ts`", async () => {
  const app = await syntaxOf({ tsconfigPath: path.join(fixtures, "app/tsconfig.app.json") });
  const { controls } = await render('<auto-story path="../app/src/Logo.vue" />\n', app);
  expect(controls!.properties.map((property) => property.name)).toEqual(["size"]);
});

test("the Markdown of the page has the props of the story's component in place of the preview", async () => {
  const result = await buildPage(
    page(
      'Text.\n\n<auto-story path="../app/src/Badge.vue" />\n',
      await syntaxOf({ tsconfigPath: path.join(fixtures, "app/tsconfig.app.json") }),
    ),
  );
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  expect(result.pages[0]!.markdown).toBe(
    'Text.\n\n**Badge**\n\n| Prop      | Type                   |\n| --------- | ---------------------- |\n| `variant` | `"solid" \\| "outline"` |\n',
  );
});

describe("problems, at the line of the element", () => {
  test("a story without `path`, and one whose `path` is bound", async () => {
    expect(await problems("Text.\n\n<auto-story />\n")).toEqual([
      'E-AUTO-STORY@page.md:3: `<auto-story>` has no `path`: give it the module of the component, like `path="./Button.vue"`.',
    ]);
    expect(await problems('<auto-story :path="file" />\n')).toEqual([
      "E-AUTO-STORY@page.md:1: `:path` of `<auto-story>` is bound: write `path` as text, since the build reads it before the page runs.",
    ]);
  });

  test("a module that doesn't exist, an export it doesn't have, and an export that isn't a component", async () => {
    expect(await problems('<auto-story path="./Missing.vue" />\n')).toEqual([
      expect.stringMatching(
        /^E-AUTO-STORY@page\.md:1: `<auto-story>` fails: Cannot find module '\.\/Missing\.vue'/,
      ),
    ]);
    expect(
      await problems('<auto-story path="../components/widget.ts" name="Missing" />\n'),
    ).toEqual([
      expect.stringMatching(/^E-AUTO-STORY@page\.md:1: `<auto-story>` fails: .*'Missing'/),
    ]);
    expect(
      await problems('<auto-story path="../components/widget.ts" name="notAComponent" />\n'),
    ).toEqual([
      "E-AUTO-STORY@page.md:1: `<auto-story>` fails: `notAComponent` of `../components/widget.ts` is not a component.",
    ]);
  });
});
