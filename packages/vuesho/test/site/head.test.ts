import { expect, test } from "vitest";
import type { HeadTag } from "../../src/site/head";
import type { Plugin } from "../../src/site/plugin";
import { createSite } from "../../src/site/site";
import { serve, type ServeOptions } from "@vuesho/testing/serve";

/** Serves a page titled `title` with the head of the config and of a plugin, and gives the head of its document. */
async function documentOf(
  {
    title = "Home",
    head = [],
    ofPlugin = [],
  }: { title?: string; head?: HeadTag[]; ofPlugin?: HeadTag[] },
  options: ServeOptions = {},
) {
  const plugin: Plugin = { name: "tags", head: () => ofPlugin };
  const site = createSite({ files: [{ type: "page", path: "index.md", data: { title } }] })
    .plugins(plugin)
    .config({ site: { name: "Docs" }, head });
  const response = await serve(site, options)(options.base ?? "/");
  expect(response.status).toBe(200);
  const html = await response.text();
  return {
    html: /^<!DOCTYPE html><html([^>]*)>/.exec(html)![1],
    body: /<body([^>]*)>/.exec(html)![1],
    head: /<head>(.*?)<\/head>/s.exec(html)![1]!,
  };
}

test("the head escapes the texts and attributes of its tags, and leaves out a tag with a name that is not one", async () => {
  const { head } = await documentOf({
    title: "Tom & <Jerry>",
    head: [
      { tag: "meta", attrs: { name: "description", content: 'say "hi"' } },
      {
        tag: "link",
        attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" },
      },
      { tag: "script", content: "if (a < b) close('</script>')" },
      { tag: "bad tag", content: "dropped" },
    ],
  });
  expect(head).toContain("<title>Tom &amp; &lt;Jerry&gt; | Docs</title>");
  expect(head).toContain('<meta name="description" content="say &quot;hi&quot;">');
  expect(head).toContain('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>');
  expect(head).toContain("<script>if (a < b) close('<\\/script>')</script>");
  expect(head).not.toContain("dropped");
});

test("a tag of the config wins over a plugin's by its key, and a tag both give is in the head once", async () => {
  const icon: HeadTag = { tag: "link", attrs: { rel: "icon", href: "/favicon.ico" } };
  const { head } = await documentOf({
    head: [{ tag: "meta", attrs: { name: "description", content: "mine" } }, icon],
    ofPlugin: [
      { tag: "meta", attrs: { name: "description", content: "from a plugin" } },
      { tag: "meta", attrs: { name: "author", content: "a plugin" } },
      icon,
    ],
  });
  expect(head.match(/<meta name="description"[^>]*>/g)).toEqual([
    '<meta name="description" content="mine">',
  ]);
  expect(head.match(/<link rel="icon"[^>]*>/g)).toEqual(['<link rel="icon" href="/favicon.ico">']);
  expect(head).toContain('<meta name="author" content="a plugin">');
});

test("a tag of the head that links to a path of the site has the base path", async () => {
  const { head } = await documentOf(
    {
      head: [
        { tag: "link", attrs: { rel: "icon", href: "/favicon.svg" } },
        { tag: "script", attrs: { src: "/analytics.js", defer: true } },
        { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.example.com" } },
        { tag: "script", attrs: { src: "//cdn.example.com/a.js" } },
        { tag: "meta", attrs: { name: "theme-color", content: "/not-a-path" } },
      ],
    },
    { base: "/docs/" },
  );
  expect(head).toContain('<link rel="icon" href="/docs/favicon.svg">');
  expect(head).toContain('<script src="/docs/analytics.js" defer></script>');
  expect(head).toContain('<link rel="preconnect" href="https://fonts.example.com">');
  expect(head).toContain('<script src="//cdn.example.com/a.js"></script>');
  expect(head).toContain('<meta name="theme-color" content="/not-a-path">');
});

test("a tag of a plugin that links to a path of the site has the base path, as one of the config", async () => {
  const { head } = await documentOf(
    {
      ofPlugin: [
        { tag: "link", attrs: { rel: "icon", href: "/favicon.svg" } },
        { tag: "script", attrs: { src: "/analytics.js", defer: true } },
        { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.example.com" } },
      ],
    },
    { base: "/docs/" },
  );
  expect(head).toContain('<link rel="icon" href="/docs/favicon.svg">');
  expect(head).toContain('<script src="/docs/analytics.js" defer></script>');
  expect(head).toContain('<link rel="preconnect" href="https://fonts.example.com">');
});

test("the attributes of `html` and `body` merge one by one into the document, outside its head", async () => {
  const document = await documentOf({
    head: [{ tag: "html", attrs: { class: "blog" } }],
    ofPlugin: [
      { tag: "html", attrs: { class: "plugin", "data-plugin": "a" } },
      { tag: "body", attrs: { id: "b" } },
    ],
  });
  expect(document.html).toBe(' lang="en" dir="ltr" class="blog" data-plugin="a"');
  expect(document.body).toBe(' id="b"');
  expect(document.head).not.toContain("<html");
  expect(document.head).not.toContain("<body");
});
