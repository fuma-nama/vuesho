// A story of `defineStory()` is a component: the Vite plugin that `storyPlugin()` gives passes it the controls of its
// component when the build compiles the call, and it renders `Story` with them, with the table of the props as its Markdown.
import path from "node:path";
import { parse } from "@ungap/structured-clone/json";
import { describe, expect, test } from "vitest";
import { babelParse } from "vue/compiler-sfc";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import type { GeneratedControls, GeneratedStory } from "../src/client/types";
import { defineStoryTransform } from "../src/define-story-transform";
import { defineStory } from "@vuesho/story/client";
import Notice from "./fixtures/components/Notice.vue";
import { notice, noticeGenerated } from "./fixtures/notice";

const fixtures = path.join(import.meta.dirname, "fixtures");
const file = path.join(fixtures, "stories.ts");

/** The module of `code` at `stories.ts` as the plugin transforms it, and the files the plugin watched. */
function transform(code: string) {
  const plugin = defineStoryTransform({ tsconfigPath: path.join(fixtures, "tsconfig.json") });
  const { handler } = plugin.transform as { handler: (code: string, id: string) => unknown };
  const watched: string[] = [];
  const context = {
    addWatchFile: (watched_: string) => watched.push(watched_),
    error: (message: string) => {
      throw new Error(message);
    },
  };
  const result = handler.call(context, code, file) as { code: string } | undefined;
  return { code: result?.code, watched };
}

/** The arguments the transformed module passes each `defineStory()`, as their source. */
function callsOf(code: string): string[][] {
  const calls: string[][] = [];
  for (const statement of babelParse(code, { sourceType: "module", plugins: ["typescript"] })
    .program.body) {
    if (statement.type !== "ExportNamedDeclaration") continue;
    const declaration = statement.declaration;
    if (declaration?.type !== "VariableDeclaration") continue;
    const init = declaration.declarations[0]!.init;
    if (init?.type !== "CallExpression") continue;
    calls.push(init.arguments.map((argument) => code.slice(argument.start!, argument.end!)));
  }
  return calls;
}

describe("the Vite plugin", () => {
  test("passes each story the controls of its component, imported by default or by name", () => {
    const { code, watched } =
      transform(`import { defineStory as story } from "@vuesho/story/client";
import Notice from "./components/Notice.vue";
import { Widget } from "./components/widget";

export const NoticeStory = story(Notice, { displayName: "A notice" });
export const WidgetStory = story(Widget);
`);
    const [[, options, generated], [, none, widget]] = callsOf(code!) as [string[], string[]];
    expect(options).toBe('{ displayName: "A notice" }');
    const read = JSON.parse(generated!) as GeneratedStory;
    expect(parse(read.controls)).toEqual(notice);
    expect(read.name).toBe("Notice");
    expect(read.table).toBe(
      [
        "| Prop        | Type               |",
        "| ----------- | ------------------ |",
        "| `text`      | `string`           |",
        '| `level?`    | `"info" \\| "warn"` |',
        "| `value?`    | `string \\| number` |",
        "| `items?`    | `Array<string>`    |",
        "| `broken?`   | `boolean`          |",
        "| `#default?` | `string`           |",
      ].join("\n"),
    );
    // A story without options gets `undefined` in their place.
    expect(none).toBe("undefined");
    const own = JSON.parse(widget!) as GeneratedStory;
    expect(own.name).toBe("Widget");
    const controls = parse(own.controls) as GeneratedControls;
    expect(controls.controls.properties.map((property) => property.name)).toEqual([
      "open",
      "title",
    ]);
    expect(watched).toContain(path.join(fixtures, "components/Notice.vue"));
  });

  test("leaves a module without `defineStory()` of `@vuesho/story/client` as it is", () => {
    expect(transform('import { defineStory } from "./own";\ndefineStory(Notice);\n').code).toBe(
      undefined,
    );
  });

  test("fails a story whose component isn't an imported name, at its line", () => {
    expect(() =>
      transform(`import { defineStory } from "@vuesho/story/client";

const Local = { render: () => null };
export const LocalStory = defineStory(Local, {});
`),
    ).toThrow(
      `${path.relative(process.cwd(), file)}:4:39: The component of \`defineStory()\` isn't an imported name, whose types the build reads: import the component, like \`import Button from "./Button.vue"\`, and pass it, like \`defineStory(Button, { ... })\`.`,
    );
  });
});

describe("the story", () => {
  const generated: GeneratedStory = { controls: noticeGenerated, name: "Notice", table: "| a |" };

  test("renders `Story` of its component with its options", async () => {
    const NoticeStory = defineStory(
      Notice,
      { args: { initial: { text: "Saved", "#default": "!" } } },
      generated,
    );
    const html = await renderToString(createSSRApp({ render: () => h(NoticeStory) }));
    expect(html.replaceAll(/<!--[^]*?-->/g, "")).toContain('<p class="notice">Saved!</p>');
  });

  test("has the table of the props as its Markdown, under `displayName` or the name of its component", async () => {
    const markdown = (component: unknown) => (component as { markdown: () => string }).markdown();
    expect(markdown(defineStory(Notice, {}, generated))).toBe("**Notice**\n\n| a |");
    expect(markdown(defineStory(Notice, { displayName: "Alert" }, generated))).toBe(
      "**Alert**\n\n| a |",
    );
  });

  test("fails without the controls, naming the plugin", () => {
    expect(() => defineStory(Notice, { displayName: "Notice" })).toThrow(
      "`defineStory()` of `Notice` has no controls, which `storyPlugin()` of `@vuesho/story` makes from the types of the component when the build compiles the call: add `storyPlugin()` to the plugins of the site, and import `defineStory` from `@vuesho/story/client`.",
    );
  });
});
