// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  onServerPrefetch,
  ref,
  shallowRef,
} from "vue";
import { renderToString } from "vue/server-renderer";
import type { Highlighter } from "vuesho/highlight";
import {
  createDynamicCodeBlock,
  DynamicCodeBlock,
} from "../../src/ui/components/dynamic-codeblock.core";
import { mount } from "@vuesho/testing/dom";

afterEach(() => {
  vi.restoreAllMocks();
});

/** A highlighter whose language loads when `load()` is called, and which marks each line as highlighted. */
function fakeHighlighter() {
  let load!: () => void;
  let fail!: (error: Error) => void;
  const loading = new Promise<void>((resolve, reject) => {
    load = resolve;
    fail = reject;
  });
  const highlighter: Highlighter = {
    loadLanguage: () => loading,
    codeToHast: (code) => ({
      type: "root",
      children: [
        {
          type: "element",
          tagName: "pre",
          properties: { className: ["shiki"] },
          children: [
            {
              type: "element",
              tagName: "code",
              properties: {},
              children: [
                {
                  type: "element",
                  tagName: "span",
                  properties: { className: ["highlighted"] },
                  children: [{ type: "text", value: code }],
                },
              ],
            },
          ],
        },
      ],
    }),
  };
  return { highlighter, load, fail };
}

const props = (highlighter: Highlighter) => ({
  lang: "ts",
  code: "const a = 1;",
  highlighter,
  options: {},
});
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
};

test("the server renders the highlighted code, and the browser hydrates it once the language loads", async () => {
  const server = fakeHighlighter();
  server.load();
  const html = await renderToString(
    createSSRApp(() => h(DynamicCodeBlock, props(server.highlighter))),
  );
  expect(html).toContain('<span class="highlighted">const a = 1;</span>');
  expect(html).not.toContain('class="line"');

  const warn = vi.spyOn(console, "warn");
  const error = vi.spyOn(console, "error");
  const container = document.createElement("div");
  container.innerHTML = html;
  const browser = fakeHighlighter();
  const code = ref("const a = 1;");
  mount(
    createSSRApp(() => h(DynamicCodeBlock, { ...props(browser.highlighter), code: code.value })),
    container,
  );
  const pre = container.querySelector("pre");
  await flush();
  // Until the language loads, the HTML of the server stays.
  expect(container.innerHTML).toBe(html);
  browser.load();
  await flush();
  expect(container.innerHTML).toBe(html);
  expect([...warn.mock.calls, ...error.mock.calls].flat().join("\n")).not.toMatch(/hydrat/i);
  // The app owns the element of the server, so a change of the code updates it.
  code.value = "const b = 2;";
  await flush();
  expect(container.querySelector("pre")).toBe(pre);
  expect(container.innerHTML).toContain('<span class="highlighted">const b = 2;</span>');
});

test("rendered in the browser, it shows the plain lines until the language loads", async () => {
  const { highlighter, load } = fakeHighlighter();
  const { container } = mount(createApp(() => h(DynamicCodeBlock, props(highlighter))));
  await flush();
  expect(container.innerHTML).toContain('<span class="line">const a = 1;</span>');
  load();
  await flush();
  expect(container.innerHTML).toContain('<span class="highlighted">const a = 1;</span>');
});

test("a language that fails to load reaches the error handler of the app", async () => {
  const { highlighter, fail } = fakeHighlighter();
  const errors: unknown[] = [];
  const app = createApp(() => h(DynamicCodeBlock, props(highlighter)));
  app.config.errorHandler = (err) => void errors.push(err);
  mount(app);
  fail(new Error("no grammar"));
  await flush();
  expect(errors).toEqual([new Error("no grammar")]);
});

test("without `wrapInSuspense`, it renders nothing until the language loads", async () => {
  const { highlighter, load } = fakeHighlighter();
  const { container } = mount(
    createApp(() => h(DynamicCodeBlock, { ...props(highlighter), wrapInSuspense: false })),
  );
  await flush();
  expect(container.querySelector("pre")).toBeNull();
  load();
  await flush();
  expect(container.innerHTML).toContain('<span class="highlighted">const a = 1;</span>');
});

test("`createDynamicCodeBlock()` gives the block with the highlighter, and its slots go to the code block", async () => {
  const { highlighter, load } = fakeHighlighter();
  const Block = createDynamicCodeBlock({ highlighter });
  const { container } = mount(
    createApp(() => h(Block, { lang: "ts", code: "const a = 1;" }, { title: () => "a.ts" })),
  );
  await flush();
  expect(container.innerHTML).toContain('<span class="line">const a = 1;</span>');
  load();
  await flush();
  expect(container.innerHTML).toContain('<span class="highlighted">const a = 1;</span>');
  expect(container.querySelector("figcaption")?.textContent).toBe("a.ts");
});

test("a highlighter from a function is created once, so it keeps the languages it loaded", async () => {
  // Like a highlighter a site creates: each one has only the languages loaded on it.
  const factory = vi.fn(async (): Promise<Highlighter> => {
    const loaded = new Set<string>();
    return {
      loadLanguage: async (...langs) => {
        for (const lang of langs) loaded.add(lang);
      },
      codeToHast: (code, { lang }) => {
        if (!loaded.has(lang)) throw new Error(`${lang} isn't loaded`);
        return fakeHighlighter().highlighter.codeToHast(`${lang}: ${code}`, { lang });
      },
    };
  });
  const lang = ref("ts");
  const errors: unknown[] = [];
  const app = createApp(() =>
    h(DynamicCodeBlock, {
      ...props(fakeHighlighter().highlighter),
      highlighter: factory,
      lang: lang.value,
    }),
  );
  app.config.errorHandler = (err) => void errors.push(err);
  const { container } = mount(app);
  await flush();
  lang.value = "py";
  await flush();
  lang.value = "ts";
  await flush();
  expect(errors).toEqual([]);
  expect(container.innerHTML).toContain('<span class="highlighted">ts: const a = 1;</span>');
  expect(factory).toHaveBeenCalledOnce();
});

// Why `Highlighted.vue` renders an async component: a component that renders at once with a ref that fills, on the
// server with `onServerPrefetch()` and in the browser once it is mounted, as the UI renders the source's Suspense
// elsewhere. The server renders the highlighted code, but the first render of the browser, before the language loads,
// gives the plain lines, so hydration replaces the HTML of the server with them until the language loads.
test("a ref that fills once mounted loses the highlighted HTML of the server when it hydrates", async () => {
  const FillsOnMount = defineComponent({
    props: { highlighter: { type: Object as () => Highlighter, required: true } },
    setup(props) {
      const loaded = shallowRef(false);
      const load = async () => {
        await props.highlighter.loadLanguage?.("ts");
        loaded.value = true;
      };
      onServerPrefetch(load);
      onMounted(load);
      // Like `Highlighted` and `Placeholder`, the two give other elements.
      return () =>
        h("pre", [
          loaded.value
            ? h("code", [h("span", { class: "highlighted" }, "const a = 1;")])
            : h("span", { class: "line" }, "const a = 1;"),
        ]);
    },
  });
  const server = fakeHighlighter();
  server.load();
  const html = await renderToString(
    createSSRApp(() => h(FillsOnMount, { highlighter: server.highlighter })),
  );
  expect(html).toBe('<pre><code><span class="highlighted">const a = 1;</span></code></pre>');

  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  container.innerHTML = html;
  const browser = fakeHighlighter();
  mount(
    createSSRApp(() => h(FillsOnMount, { highlighter: browser.highlighter })),
    container,
  );
  await flush();
  expect([...warn.mock.calls, ...error.mock.calls].flat().join("\n")).toMatch(/Hydration/);
  expect(container.innerHTML).toBe('<pre><span class="line">const a = 1;</span></pre>');
  browser.load();
  await flush();
  expect(container.innerHTML).toBe(html);
});
