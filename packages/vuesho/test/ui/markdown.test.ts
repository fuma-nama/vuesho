import { expect, test } from "vitest";
import { createSSRApp, h, type FunctionalComponent } from "vue";
import { renderToString } from "vue/server-renderer";
import { gfm } from "../../src/markdown/gfm";
import { createMarkdownRenderer } from "../../src/ui/markdown";

const { Markdown } = createMarkdownRenderer({ markdownItPlugins: [gfm] });
const render = (md: string, components?: Record<string, unknown>) =>
  renderToString(createSSRApp(() => h(Markdown, { components }, () => md)));

test("renders the Markdown of its default slot, with HTML as text", async () => {
  const html = await render("A **b** <script>alert(1)</script> {{ c }}\n\n- one\n- [x] two");
  expect(html).toContain(
    "<p>A <strong>b</strong> &lt;script&gt;alert(1)&lt;/script&gt; {{ c }}</p>",
  );
  // A tight list has no paragraphs, and a task item has a disabled checkbox.
  expect(html).toContain("<li>one</li>");
  expect(html).toContain('<input type="checkbox" checked disabled> two');
});

test("a code block is a `pre` with its `lang` and `code`, which a component renders", async () => {
  const CodeBlock: FunctionalComponent<{ lang: string; code: string }> = (props) =>
    h("div", { "data-lang": props.lang }, props.code);
  const html = await render("```ts title=a\nconst a = 1;\n```\n\n    plain", { pre: CodeBlock });
  expect(html).toContain('<div data-lang="ts">const a = 1;</div>');
  expect(html).toContain('<div data-lang="text">plain</div>');
});
