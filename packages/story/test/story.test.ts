// `Story` renders on the server: the panel of a component, its presets from `args`, and the check of `args`.
import { expect, test, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { TranslationProvider } from "vuesho/ui/translate";
import { Story } from "@vuesho/story/client";
import type { ObjectNode, TypeNode } from "@vuesho/story/type-tree";
import type { WithControlProps } from "@vuesho/story/ui/provider";
import packs from "../src/.translations/packs.json";
import Notice from "./fixtures/components/Notice.vue";
import { noticeGenerated } from "./fixtures/notice";

/** Renders `Story` of `Notice` on the server, without the comments of fragments. */
async function render(props: Record<string, unknown>, translations?: Record<string, string>) {
  const story = () => h(Story, { component: Notice, generated: noticeGenerated, ...props });
  const app = createSSRApp({
    render: () => (translations ? h(TranslationProvider, { translations }, story) : story()),
  });
  return (await renderToString(app)).replaceAll(/<!--[^]*?-->/g, "");
}

/** The props that `Story` gives its panel, which its default slot receives. */
async function panelOf(props: Record<string, unknown>): Promise<WithControlProps> {
  let panel: WithControlProps | undefined;
  const app = createSSRApp({
    render: () =>
      h(
        Story,
        { component: Notice, generated: noticeGenerated, ...props },
        {
          default: (received: WithControlProps) => {
            panel = received;
            return h("div");
          },
        },
      ),
  });
  await renderToString(app);
  return panel!;
}

const names = (node: TypeNode) => (node as ObjectNode).properties.map((property) => property.name);

test("the server renders the component with its arguments, a slot from `#default`, and the rows of its controls", async () => {
  const html = await render({
    displayName: "Notice",
    args: { initial: { text: "Saved", level: "warn", value: 3, "#default": "!" } },
  });
  expect(html).toContain(
    '<p class="notice" data-level="warn">Saved<span class="value">3</span>!</p>',
  );
  expect(html).toContain("Notice");
  for (const name of ["text", "level", "value", "items", "broken", "#default"]) {
    expect(html).toContain(`title="${name}"`);
  }
  // A union has the select of its members, and the value picks the member.
  expect(html).toContain('aria-label="Type"');
});

test("each variant has its arguments: `fixed` merges into `initial`, and its props have no controls", async () => {
  const { presets } = await panelOf({
    args: [
      { variant: "Info", initial: { text: "Hello" } },
      {
        variant: "Warning",
        description: "A warning",
        initial: { text: "Careful" },
        fixed: { level: "warn", value: 1 },
      },
    ],
  });
  expect(presets.map(({ variant, description }) => [variant, description])).toEqual([
    ["Info", undefined],
    ["Warning", "A warning"],
  ]);
  expect(presets[0]!.defaultValues).toEqual({ text: "Hello" });
  expect(names(presets[0]!.controls)).toEqual([
    "text",
    "level",
    "value",
    "items",
    "broken",
    "#default",
  ]);
  expect(presets[1]!.defaultValues).toEqual({ text: "Careful", level: "warn", value: 1 });
  expect(names(presets[1]!.controls)).toEqual(["text", "items", "broken", "#default"]);
});

test("`controls.node` replaces the controls, and `controls.transform` changes them", async () => {
  const node: TypeNode = { type: "object", properties: [] };
  const { presets } = await panelOf({
    args: [
      { variant: "Own", controls: { node } },
      {
        variant: "Fewer",
        controls: {
          transform: (controls: ObjectNode) => ({
            ...controls,
            properties: controls.properties.filter((property) => property.name !== "broken"),
          }),
        },
      },
    ],
  });
  expect(presets[0]!.controls).toBe(node);
  expect(names(presets[1]!.controls)).toEqual(["text", "level", "value", "items", "#default"]);
});

test("`args` with a key that is neither a prop nor a slot, or with a value of another type, fails the render", async () => {
  await expect(render({ displayName: "Notice", args: { initial: { txt: "Hi" } } })).rejects.toThrow(
    "`args.initial` of the story of `Notice` sets `txt`, which is neither a prop nor a slot of its component: use one of `text`, `level`, `value`, `items`, `broken`, `onDismiss`, `#default`, `class`, `style`.",
  );
  await expect(
    render({ args: [{ variant: "A" }, { variant: "B", fixed: { level: "error" } }] }),
  ).rejects.toThrow(
    '`args[1].fixed` of the story of `Notice` sets `level` to "error", which isn\'t a value of `"info" | "warn"`.',
  );
  // `class`, `style`, the listener of an event and a slot pass, and an optional prop takes `undefined`.
  const html = await render({
    args: {
      initial: {
        text: "Hi",
        class: "wide",
        style: { color: "red" },
        onDismiss: () => {},
        "#default": "!",
        level: undefined,
      },
    },
  });
  expect(html).toContain('<p class="notice wide" style="color:red;">Hi!</p>');
});

test("a story with `frame` renders the frame of the page, not the component", async () => {
  const html = await render({
    args: { initial: { text: "Shell" } },
    frame: { src: "/story/notice" },
  });
  expect(html).not.toContain('class="notice"');
  // The frame loads once the page is idle in the browser, so the server renders its viewport only.
  expect(html).toContain('style="aspect-ratio:1280 / 800;"');
  expect(html).not.toContain("<iframe");
});

test("the `src` of a frame is a page of the site, which gets the base path", async () => {
  vi.stubEnv("BASE_URL", "/docs/");
  try {
    const { frame } = await panelOf({ frame: { src: "/story/notice", width: 640 } });
    expect(frame).toEqual({ src: "/docs/story/notice", width: 640 });
  } finally {
    vi.unstubAllEnvs();
  }
});

test("the texts of the panel come from the translations of the site, like the Japanese pack", async () => {
  const html = await render(
    { args: [{ variant: "A", initial: { text: "Hi" } }, { variant: "B" }] },
    packs.ja,
  );
  expect(html).toContain(packs.ja["Props(story controls)"]);
  expect(html).toContain(packs.ja["Variant(story controls)"]);
});
