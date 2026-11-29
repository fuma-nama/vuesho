import { expect, test } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { renderers } from "../src/ui/markdown/parse";

// A block of an answer, as the core's Markdown renderer renders it with the plugins of the chat.
const html = async (source: string, live: boolean) => {
  const { Markdown } = live ? renderers.streamed : renderers.plain;
  const out = await renderToString(createSSRApp(() => h(Markdown, null, () => source)));
  return out.replace(/<!--[^>]*-->/g, "");
};

test("elements, with their properties", async () => {
  expect(await html("## Install\n\nRun [the CLI](/cli) with `npx`.", false)).toBe(
    '<h2>Install</h2><p>Run <a href="/cli">the CLI</a> with <code>npx</code>.</p>',
  );
});

test("a code block is a `pre` with its language and its code, which the chat's code block renders", async () => {
  expect(await html("```ts\nconst a = 1;\n```", false)).toBe(
    '<pre lang="ts" code="const a = 1;"></pre>',
  );
  expect(await html("    indented", false)).toBe('<pre lang="text" code="indented"></pre>');
});

test("GFM: tables, strikethrough and links in the text", async () => {
  expect(await html("| a | b |\n| :- | - |\n| 1 | ~~2~~ |", false)).toBe(
    '<table><thead><tr><th style="text-align:left">a</th><th>b</th></tr></thead><tbody><tr><td style="text-align:left">1</td><td><s>2</s></td></tr></tbody></table>',
  );
  expect(await html("See https://acme.dev.", false)).toBe(
    '<p>See <a href="https://acme.dev">https://acme.dev</a>.</p>',
  );
});

test("GFM: a host after `www.` is a link, as remark-gfm gives it, while a file name stays text", async () => {
  expect(await html("See www.acme.dev, or main.rs.", false)).toBe(
    '<p>See <a href="http://www.acme.dev">www.acme.dev</a>, or main.rs.</p>',
  );
});

test("a tight list has no paragraphs, images and breaks are elements, and HTML is text", async () => {
  expect(await html("- one\n- two", false)).toBe("<ul><li>one</li><li>two</li></ul>");
  expect(await html("![logo](/logo.png)  \nnext <b>bold</b>", false)).toBe(
    '<p><img src="/logo.png" alt="logo"><br>next &lt;b&gt;bold&lt;/b&gt;</p>',
  );
});

test("a link of a script is not a link", async () => {
  expect(await html("[x](javascript:alert(1))", false)).toBe("<p>[x](javascript:alert(1))</p>");
});

test("while streaming, each word fades in, but in code blocks", async () => {
  expect(await html("Two words `a b`", true)).toBe(
    '<p><span class="motion-safe:animate-fd-fade-in">Two</span><span class="motion-safe:animate-fd-fade-in"> words</span><span class="motion-safe:animate-fd-fade-in"> </span><code><span class="motion-safe:animate-fd-fade-in">a</span><span class="motion-safe:animate-fd-fade-in"> b</span></code></p>',
  );
  expect(await html("```\na b\n```", true)).toBe('<pre lang="text" code="a b"></pre>');
});

test("GFM: a task list has a disabled checkbox in each item, as remark-gfm gives it", async () => {
  expect(await html("- [ ] Install\n- [x] Configure", false)).toBe(
    '<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" disabled> Install</li><li class="task-list-item"><input type="checkbox" checked disabled> Configure</li></ul>',
  );
});

test("GFM: footnotes link to their notes and back, as remark-gfm gives them, and there is no inline note", async () => {
  expect(await html("Use the CLI[^cli], twice[^cli].\n\n[^cli]: The `vuesho` binary.", false)).toBe(
    '<p>Use the CLI<sup><a href="#user-content-fn-cli" id="user-content-fnref-cli" data-footnote-ref aria-describedby="footnote-label">1</a></sup>, twice<sup><a href="#user-content-fn-cli" id="user-content-fnref-cli-2" data-footnote-ref aria-describedby="footnote-label">1</a></sup>.</p><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-cli"><p>The <code>vuesho</code> binary. <a href="#user-content-fnref-cli" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">\u21a9</a> <a href="#user-content-fnref-cli-2" data-footnote-backref aria-label="Back to reference 1-2" class="data-footnote-backref">\u21a9<sup>2</sup></a></p></li></ol></section>',
  );
  expect(await html("A^[note]", false)).toBe("<p>A^[note]</p>");
});
