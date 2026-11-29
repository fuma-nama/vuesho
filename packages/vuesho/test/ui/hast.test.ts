import type { Root } from "hast";
import { expect, test } from "vitest";
import { createSSRApp, h, type VNode } from "vue";
import { renderToString } from "vue/server-renderer";
import { toVNodes } from "../../src/ui/hast";

// A highlighted code block, as Shiki gives it.
const tree: Root = {
  type: "root",
  children: [
    {
      type: "element",
      tagName: "pre",
      properties: { class: "shiki", tabindex: "0" },
      children: [
        {
          type: "element",
          tagName: "code",
          properties: {},
          children: [
            {
              type: "element",
              tagName: "span",
              properties: { class: "line" },
              children: [
                {
                  type: "element",
                  tagName: "span",
                  properties: { style: "color:#F00;--shiki-dark:#0F0" },
                  children: [{ type: "text", value: 'a < "b"' }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

test("the spans of highlighted code render as one HTML string, as the elements would", async () => {
  const root = toVNodes(tree) as VNode;
  const code = ((root.children as VNode[])[0]!.children as VNode[])[0]!;
  expect(code.props?.innerHTML).toBe(
    '<span class="line"><span style="color:#F00;--shiki-dark:#0F0">a &lt; &quot;b&quot;</span></span>',
  );
  expect(await renderToString(createSSRApp(() => h(() => toVNodes(tree))))).toBe(
    '<!--[--><pre class="shiki" tabindex="0"><code><span class="line"><span style="color:#F00;--shiki-dark:#0F0">a &lt; &quot;b&quot;</span></span></code></pre><!--]-->',
  );
});

test("a component for spans keeps them elements", () => {
  const root = toVNodes(tree, { components: { span: "b" } }) as VNode;
  const code = ((root.children as VNode[])[0]!.children as VNode[])[0]!;
  expect(code.props?.innerHTML).toBeUndefined();
});
