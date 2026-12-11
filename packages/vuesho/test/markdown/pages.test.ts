import type { MarkdownIt } from "markdown-it";
import { describe, expect, test } from "vitest";
import type { MarkdownEnv } from "../../src/markdown/index";
import {
  buildPage,
  compilePage,
  fumadocs,
  type MarkdownError,
  type PageCase,
} from "@vuesho/testing/pages";

describe("the content of an element is Markdown, indented freely, and ends at its closing tag", () => {
  test("a closing tag indented in a list item ends the element around the list", async () => {
    const page: PageCase = {
      source: "<Callout>\n- item one\n- item two\n  </Callout>\n\n## After\n\nTail.\n",
    };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><ul><li>item one</li><li>item two</li></ul></aside><h2 id="after">After</h2><p>Tail.</p>',
          toc: [{ title: "After", url: "#after", depth: 2 }],
          structuredData: {
            headings: [{ id: "after", content: "After" }],
            contents: [
              { content: "item one" },
              { content: "item two" },
              { heading: "after", content: "Tail." },
            ],
          },
          markdown: "<Callout>\n- item one\n- item two\n</Callout>\n\n## After [#after]\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag after a list ends the element", async () => {
    const page: PageCase = {
      source: "<Callout>\n- item one\n- item two\n</Callout>\n\n## After\n\nTail.\n",
    };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><ul><li>item one</li><li>item two</li></ul></aside><h2 id="after">After</h2><p>Tail.</p>',
          toc: [{ title: "After", depth: 2, url: "#after" }],
          structuredData: {
            headings: [{ id: "after", content: "After" }],
            contents: [
              { content: "item one" },
              { content: "item two" },
              { heading: "after", content: "Tail." },
            ],
          },
          markdown: "<Callout>\n- item one\n- item two\n</Callout>\n\n## After [#after]\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag after a line of a paragraph ends the element, not the paragraph", async () => {
    const page: PageCase = { source: "<Callout>\nSome text\n</Callout>\n\nTail.\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>Some text</p></aside><p>Tail.</p>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Some text" }, { content: "Tail." }],
          },
          markdown: "<Callout>\nSome text\n</Callout>\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a line of text right after the closing tag is a paragraph after the element", async () => {
    const page: PageCase = { source: "<Callout>\nText\n</Callout>\nMore text right after\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>Text</p></aside><p>More text right after</p>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Text" }, { content: "More text right after" }],
          },
          markdown: "<Callout>\nText\n</Callout>\n\nMore text right after\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("the content is as deep as its least indented line", async () => {
    const page: PageCase = {
      source: "<Callout>\n    deep line\n  less line\n</Callout>\n\nTail.\n",
    };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>deep line less line</p></aside><p>Tail.</p>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "deep line\nless line" }, { content: "Tail." }],
          },
          markdown: "<Callout>\ndeep line\nless line\n</Callout>\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an indented code block can be the first block of the content", async () => {
    const page: PageCase = { source: "<Callout>\n      code-ish\n\n  text\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><pre>code-ish</pre><p>text</p></aside>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "text" }] },
          markdown: "<Callout>\n```\ncode-ish\n```\n\ntext\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an indented code block can be the first line of the content", async () => {
    const page: PageCase = { source: "<Callout>\n      const a = 1;\n  Text\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><pre>const a = 1;</pre><p>Text</p></aside>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Text" }] },
          markdown: "<Callout>\n```\nconst a = 1;\n```\n\nText\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an indented code block between paragraphs of the content", async () => {
    const page: PageCase = {
      source: "<Callout>\n  Text\n\n      const a = 1;\n\n  More\n</Callout>\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>Text</p><pre>const a = 1;</pre><p>More</p></aside>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Text" }, { content: "More" }] },
          markdown: "<Callout>\nText\n\n```\nconst a = 1;\n```\n\nMore\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a line four columns deeper than the content is code", async () => {
    const page: PageCase = { source: "<Callout>\n  Text\n\n      code here\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>Text</p><pre>code here</pre></aside>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Text" }] },
          markdown: "<Callout>\nText\n\n```\ncode here\n```\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a deep first line is code when a later line is at the element's indent", async () => {
    const page: PageCase = { source: "<Callout>\n    deep\n## H\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><pre>deep</pre><h2 id="h">H</h2></aside>',
          toc: [{ title: "H", url: "#h", depth: 2 }],
          structuredData: { headings: [{ id: "h", content: "H" }], contents: [] },
          markdown: "<Callout>\n```\ndeep\n```\n\n## H [#h]\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a list indented deeper than the text after it", async () => {
    const page: PageCase = { source: "<Callout>\n    - deep item\n  next para\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><ul><li>deep item next para</li></ul></aside>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "deep item\nnext para" }] },
          markdown: "<Callout>\n- deep item\n  next para\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a list indented deeper than a paragraph after a blank line", async () => {
    const page: PageCase = { source: "<Callout>\n    - a\n    - b\n\n  para\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><ul><li>a</li><li>b</li></ul><p>para</p></aside>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "a" }, { content: "b" }, { content: "para" }],
          },
          markdown: "<Callout>\n- a\n- b\n\npara\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("nested elements indented by two, with an indented code block in the inner one", async () => {
    const page: PageCase = {
      source:
        '<Tabs :items="[\'a\']">\n  <Tab value="a">\n    Deep **a**\n\n        code4\n  </Tab>\n</Tabs>\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="Tabs" items="[&quot;a&quot;]"><div data-c="Tab" value="a"><p>Deep <strong>a</strong></p><pre>code4</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Deep **a**" }] },
          markdown:
            '<Tabs :items=\'["a"]\'>\n<Tab value="a">\nDeep **a**\n\n```\ncode4\n```\n</Tab>\n</Tabs>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag in a fenced code block is code", async () => {
    const page: PageCase = { source: "<Callout>\n```html\n</Callout>\n```\n</Callout>\n\nTail.\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><pre>&lt;/Callout></pre></aside><p>Tail.</p>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Tail." }] },
          markdown: "<Callout>\n```html\n</Callout>\n```\n</Callout>\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag in a comment is part of the comment", async () => {
    const page: PageCase = {
      source: "<Callout>\n<!--\n</Callout>\n-->\nText.\n</Callout>\n\nTail.\n",
    };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>Text.</p></aside><p>Tail.</p>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Text." }, { content: "Tail." }] },
          markdown: "<Callout>\nText.\n</Callout>\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a comment over several lines in an element holds a closing tag", async () => {
    const page: PageCase = { source: "<Callout>\n<!--\n  </Callout>\n-->\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"></aside>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "<Callout />" }] },
          markdown: "<Callout />\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element inside one of the same name closes first", async () => {
    const page: PageCase = { source: "<div>\n<div>\ninner\n</div>\nouter\n</div>\n\nTail.\n" };
    const expected = {
      pages: [
        {
          html: "<div><div><p>inner</p></div><p>outer</p></div><p>Tail.</p>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "inner" }, { content: "outer" }, { content: "Tail." }],
          },
          markdown: "<div>\n<div>\ninner\n</div>\n\nouter\n</div>\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a line of tags closes an element and opens the next", async () => {
    const page: PageCase = {
      source:
        '<Tabs :items="[\'a\',\'b\']">\n<Tab value="a">\n\nA\n\n</Tab><Tab value="b">\n\nB\n\n</Tab>\n</Tabs>\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="Tabs" items="[&quot;a&quot;,&quot;b&quot;]"><div data-c="Tab" value="a"><p>A</p></div><div data-c="Tab" value="b"><p>B</p></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "A" }, { content: "B" }] },
          markdown:
            '<Tabs :items=\'["a","b"]\'>\n<Tab value="a">\nA\n</Tab>\n\n<Tab value="b">\nB\n</Tab>\n</Tabs>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element opened and closed on one line of tags is a block", async () => {
    const page: PageCase = { source: "<div><span>x</span></div>\n\nTail\n" };
    const expected = {
      pages: [
        {
          html: "<div><span>x</span></div><p>Tail</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "x" }, { content: "Tail" }] },
          markdown: "<div><span>x</span></div>\n\nTail\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element inside a quote", async () => {
    const page: PageCase = { source: "> <Callout>\n> quoted\n> </Callout>\n\nTail.\n" };
    const expected = {
      pages: [
        {
          html: '<blockquote><aside data-c="Callout"><p>quoted</p></aside></blockquote><p>Tail.</p>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "> <Callout>quoted</Callout>" }, { content: "Tail." }],
          },
          markdown: "> <Callout>\n> quoted\n> </Callout>\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a quote inside an element", async () => {
    const page: PageCase = { source: "<Callout>\n> quote\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><blockquote><p>quote</p></blockquote></aside>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "> quote" }] },
          markdown: "<Callout>\n> quote\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a tag over several lines of a quote", async () => {
    const page: PageCase = { source: '> <Callout\n>   title="x">\n> body\n> </Callout>\n\n' };
    const expected = {
      pages: [
        {
          html: '<blockquote><aside data-c="Callout" title="x"> body </aside></blockquote>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: '> <Callout title="x">body</Callout>' }],
          },
          markdown: '> <Callout title="x">\n> body\n> </Callout>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element inside a list item", async () => {
    const page: PageCase = { source: "- <Callout>\n  in item\n  </Callout>\n- next\n\n" };
    const expected = {
      pages: [
        {
          html: '<ul><li><aside data-c="Callout"><p>in item</p></aside></li><li>next</li></ul>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "in item" }, { content: "next" }] },
          markdown: "- <Callout>\n  in item\n  </Callout>\n- next\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element inside a nested list item", async () => {
    const page: PageCase = { source: "- a\n  - b\n    <Callout>\n    text\n    </Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<ul><li>a <ul><li>b<aside data-c="Callout"><p>text</p></aside></li></ul></li></ul>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "a" }, { content: "b" }, { content: "text" }],
          },
          markdown: "- a\n  - b\n    <Callout>\n    text\n    </Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a table as the content of an element", async () => {
    const page: PageCase = { source: "<Callout>\n| a | b |\n| - | - |\n| 1 | 2 |\n</Callout>\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table></aside>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: "| a   | b   |\n| --- | --- |\n| 1   | 2   |", table: "table-0" },
            ],
          },
          markdown: "<Callout>\n| a   | b   |\n| --- | --- |\n| 1   | 2   |\n</Callout>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("twenty nested elements, each indented", async () => {
    const page: PageCase = {
      source:
        "<div>\n  <div>\n    <div>\n      <div>\n        <div>\n          <div>\n            <div>\n              <div>\n                <div>\n                  <div>\n                    <div>\n                      <div>\n                        <div>\n                          <div>\n                            <div>\n                              <div>\n                                <div>\n                                  <div>\n                                    <div>\n                                      <div>\n                                        x\n                                      </div>\n                                    </div>\n                                  </div>\n                                </div>\n                              </div>\n                            </div>\n                          </div>\n                        </div>\n                      </div>\n                    </div>\n                  </div>\n                </div>\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n</div>\n",
    };
    const expected = {
      pages: [
        {
          html: "<div><div><div><div><div><div><div><div><div><div><div><div><div><div><div><div><div><div><div><div><p>x</p></div></div></div></div></div></div></div></div></div></div></div></div></div></div></div></div></div></div></div></div>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "x" }] },
          markdown:
            "<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\nx\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });
});

describe("problems of elements are at the author's line and column", () => {
  test("a closing tag in a `<pre>` closes the element, since Vue reads the tags of `<pre>`", async () => {
    const page: PageCase = {
      source: "<Callout>\n<pre>\n</Callout>\n</pre>\n</Callout>\n\nTail.\n",
    };
    const expected = { problems: ["E-CLOSE-UNMATCHED@4:1", "E-CLOSE-UNMATCHED@5:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag that skips an open element leaves it unclosed", async () => {
    const page: PageCase = { source: "<Callout>\n<div>\ntext\n</Callout>\n\nTail.\n" };
    const expected = { problems: ["E-ELEMENT-UNCLOSED@2:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element of a list item closed below the item is unclosed", async () => {
    const page: PageCase = { source: "- <Callout>\n  in item\n</Callout>\n\n" };
    const expected = { problems: ["E-ELEMENT-UNCLOSED@1:3", "E-CLOSE-UNMATCHED@3:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag inside a quote closes nothing outside it", async () => {
    const page: PageCase = { source: "<Callout>\n> quote\n> </Callout>\n\nTail\n" };
    const expected = { problems: ["E-ELEMENT-UNCLOSED@1:1", "E-CLOSE-UNMATCHED@3:3"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag with text after it on its line closes nothing", async () => {
    const page: PageCase = { source: "<Callout>\nText\n</Callout> trailing\n\n" };
    const expected = { problems: ["E-ELEMENT-UNCLOSED@1:1", "E-CLOSE-UNMATCHED@3:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element without its closing tag", async () => {
    const page: PageCase = { source: "<Callout>\ntext\n\n## H\n\n" };
    const expected = { problems: ["E-ELEMENT-UNCLOSED@1:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a closing tag without its element", async () => {
    const page: PageCase = { source: "</Callout>\n\ntext\n\n" };
    const expected = { problems: ["E-CLOSE-UNMATCHED@1:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an inline element its paragraph doesn't close", async () => {
    const page: PageCase = { source: "Text <span>open\n\nNext\n\n" };
    const expected = { problems: ["E-ELEMENT-UNCLOSED@1:6"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("content deeper than markdown-it's limit", async () => {
    const page: PageCase = {
      source:
        "<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\nx\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n",
    };
    const expected = { problems: ["E-ELEMENT-DEPTH@100:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("101 nested elements", async () => {
    const page: PageCase = {
      source:
        "<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\n<div>\nx\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n</div>\n",
    };
    const expected = { problems: ["E-ELEMENT-DEPTH@100:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("elements nested up to markdown-it's limit render their content", async () => {
    for (const depth of [30, 49, 50, 60, 99]) {
      const source = `${"<div>\n".repeat(depth)}x\n${"</div>\n".repeat(depth)}`;
      const result = await buildPage({ source });
      expect("pages" in result && result.pages[0]!.html).toBe(
        `${"<div>".repeat(depth)}<p>x</p>${"</div>".repeat(depth)}`,
      );
    }
  });
});

describe("the syntax of a page", () => {
  test("CRLF line endings", async () => {
    const page: PageCase = { source: "<Callout>\r\n  Text\r\n</Callout>\r\n\r\n## H\r\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>Text</p></aside><h2 id="h">H</h2>',
          toc: [{ title: "H", url: "#h", depth: 2 }],
          structuredData: {
            headings: [{ id: "h", content: "H" }],
            contents: [{ content: "Text" }],
          },
          markdown: "<Callout>\nText\n</Callout>\n\n## H [#h]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("frontmatter after a byte order mark, with spaces after its lines", async () => {
    const page: PageCase = { source: "﻿--- \ntitle: X\n---  \n\n## H\n" };
    const expected = {
      pages: [
        {
          html: '<h2 id="h">H</h2>',
          toc: [{ title: "H", depth: 2, url: "#h" }],
          structuredData: { headings: [{ id: "h", content: "H" }], contents: [] },
          markdown: "## H [#h]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an empty frontmatter block", async () => {
    const page: PageCase = { source: "---\n---\n\n## H\n" };
    const expected = {
      pages: [
        {
          html: '<h2 id="h">H</h2>',
          toc: [{ title: "H", depth: 2, url: "#h" }],
          structuredData: { headings: [{ id: "h", content: "H" }], contents: [] },
          markdown: "## H [#h]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an escape is text, escaped braces are text beside an interpolation, `{{ }}` is Vue's, and code is literal", async () => {
    const page: PageCase = {
      source:
        "\\*not em\\* and \\{\\{ 1 + 1 }}, \\{{ 1 }} and {\\{ 1 }} beside {{ 1 + 1 }}, not `{{ x }}`\n\n",
    };
    const expected = {
      pages: [
        {
          html: "<p>*not em* and {{ 1 + 1 }}, {{ 1 }} and {{ 1 }} beside 2, not <code>{{ x }}</code></p>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              {
                content:
                  "\\*not em\\* and {{ 1 + 1 }}, {{ 1 }} and {{ 1 }} beside 2, not `{{ x }}`",
              },
            ],
          },
          markdown: "\\*not em\\* and {{ 1 + 1 }}, {{ 1 }} and {{ 1 }} beside 2, not `{{ x }}`\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a `<` that starts no tag, braces and a tag in code are text", async () => {
    const page: PageCase = { source: "a < b and {a, b} and \\<Tag> and `Array<string>`\n\n" };
    const expected = {
      pages: [
        {
          html: "<p>a &lt; b and {a, b} and &lt;Tag&gt; and <code>Array&lt;string&gt;</code></p>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "a < b and {a, b} and \\<Tag> and `Array<string>`" }],
          },
          markdown: "a < b and {a, b} and \\<Tag> and `Array<string>`\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a void tag or a component that closes itself, in a line or on its own, stays in its paragraph", async () => {
    const page: PageCase = {
      source: 'Line one<br>\nLine two\n<br>\nLine three\n<Card title="x" />\nLine four\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<p>Line one<br> Line two <br> Line three <div data-c="Card" title="x"></div> Line four</p>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: 'Line one\nLine two\n\nLine three\n<Card title="x" />\nLine four' },
            ],
          },
          markdown: 'Line one<br />\nLine two\n<br />\nLine three\n<Card title="x" />\nLine four\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a line of void tags", async () => {
    const page: PageCase = { source: '<br>\n\n<img src="/a.png" alt="a">\n\n' };
    const expected = {
      pages: [
        {
          html: '<br><img src="/a.png" alt="a">',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: '<br />\n\n<img src="/a.png" alt="a" />\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an HTML element holds Markdown", async () => {
    const page: PageCase = { source: "<div>\n\n**md**\n\n</div>\n\n" };
    const expected = {
      pages: [
        {
          html: "<div><p><strong>md</strong></p></div>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "**md**" }] },
          markdown: "<div>\n**md**\n</div>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a comment on its own line", async () => {
    const page: PageCase = { source: "<!-- a comment -->\n\nText\n\n" };
    const expected = {
      pages: [
        {
          html: "<p>Text</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Text" }] },
          markdown: "Text\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a line of only elements is a flow of elements", async () => {
    const page: PageCase = { source: '<Badge text="a" /> <Badge text="b" />\n\n' };
    const expected = {
      pages: [
        {
          html: '<span data-c="Badge" text="a"></span><span data-c="Badge" text="b"></span>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: '<Badge text="a" />\n\n<Badge text="b" />\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element with a dash is an element", async () => {
    const page: PageCase = { source: '<x-widget foo="1">\n\ninside\n\n</x-widget>\n\n' };
    const expected = {
      pages: [
        {
          html: '<x-widget foo="1"><p>inside</p></x-widget>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "inside" }] },
          markdown: '<x-widget foo="1">\ninside\n</x-widget>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a built-in component of Vue keeps its tag", async () => {
    const page: PageCase = {
      source:
        "<transition>\n\ninside\n\n</transition>\n\n<keep-alive>\n\nkept\n\n</keep-alive>\n\n",
    };
    const expected = {
      pages: [
        {
          html: "<p>inside</p><p>kept</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "inside" }, { content: "kept" }] },
          markdown: "inside\n\nkept\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a capitalized tag is a component, and any other tag an element, as in MDX", async () => {
    const page: PageCase = {
      source:
        '<Card>One</Card>\n\n<card>Two</card>\n\nA <x-widget size="2">widget</x-widget>.\n\n<my-card>\n\n**Three**\n\n</my-card>\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="Card">One</div><card>Two</card><p>A <x-widget size="2">widget</x-widget>.</p><my-card><p><strong>Three</strong></p></my-card>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: "<Card>One</Card>" },
              { content: "Two" },
              { content: "A widget." },
              { content: "**Three**" },
            ],
          },
          markdown:
            '<Card>One</Card>\n\n<card>Two</card>\n\nA <x-widget size="2">widget</x-widget>.\n\n<my-card>\n**Three**\n</my-card>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a capitalized tag that names no component is a problem at its line", async () => {
    expect(await buildPage({ source: "Text.\n\n<Cardd>x</Cardd>\n" })).toEqual({
      problems: ["E-UNKNOWN-COMPONENT@3:1"],
    });
  });

  test("a `<component>` without `is` is a problem at its line", async () => {
    expect(await buildPage({ source: "Text.\n\n<component>x</component>\n" })).toEqual({
      problems: ["E-COMPONENT-IS@3:1"],
    });
  });

  test("`<component is>` renders the component it names", async () => {
    const page: PageCase = { source: '<component is="Badge" text="x" />\n\n' };
    const expected = {
      pages: [
        {
          html: '<Badge text="x"></Badge>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: '<component is="Badge" text="x" />\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("`<script>` declares values the template reads, and its frontmatter stays in the build", async () => {
    const page: PageCase = {
      source:
        "<script>\nexport const frontmatter = { description: 'x' };\nexport const v = 2;\n</script>\n\nValue {{ v }}\n\n",
    };
    const expected = {
      pages: [
        {
          html: "<p>Value 2</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Value 2" }] },
          markdown: "Value 2\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("`<style module>` is left out of the Markdown", async () => {
    const page: PageCase = { source: "Text\n\n<style module>\n.a { color: red }\n</style>\n\n" };
    const expected = {
      pages: [
        {
          html: "<p>Text</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Text" }] },
          markdown: "Text\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a param in kebab-case is a camel-cased prop", async () => {
    const page: PageCase = {
      source: "## On {{ myParam }}\n\n",
      params: ["my-param"],
      props: [{ myParam: "v" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="on-v">On v</h2>',
          toc: [{ title: "On v", url: "#on-v", depth: 2 }],
          structuredData: { headings: [{ id: "on-v", content: "On v" }], contents: [] },
          markdown: "## On v [#on-v]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });
});

describe("headings", () => {
  test("ids, `[#id]`, `[!toc]` and `[toc]`, and titles with code, emphasis, links and components", async () => {
    const page: PageCase = {
      source:
        '## Hello `code` *em* [link](/x) <Badge text="hi" />\n\n## Custom [#my-id]\n\n## No toc [!toc]\n\n## Only toc [toc]\n\n## Hello `code` *em* [link](/x) <Badge text="hi" />\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="hello-code-em-link-">Hello <code>code</code> <em>em</em> <a data-c="a" href="/x">link</a> <span data-c="Badge" text="hi"></span></h2><h2 id="my-id">Custom</h2><h2 id="no-toc">No toc</h2><h2 id="hello-code-em-link--1">Hello <code>code</code> <em>em</em> <a data-c="a" href="/x">link</a> <span data-c="Badge" text="hi"></span></h2>',
          toc: [
            {
              title: [
                "Hello ",
                { type: "code", children: ["code"] },
                " ",
                { type: "em", children: ["em"] },
                " link ",
                { type: "component", name: "Badge", props: { text: "hi" }, children: [] },
              ],
              url: "#hello-code-em-link-",
              depth: 2,
            },
            { title: "Custom", url: "#my-id", depth: 2 },
            { title: "Only toc", url: "#only-toc", depth: 2 },
            {
              title: [
                "Hello ",
                { type: "code", children: ["code"] },
                " ",
                { type: "em", children: ["em"] },
                " link ",
                { type: "component", name: "Badge", props: { text: "hi" }, children: [] },
              ],
              url: "#hello-code-em-link--1",
              depth: 2,
            },
          ],
          structuredData: {
            headings: [
              { id: "hello-code-em-link-", content: "Hello `code` *em* link" },
              { id: "my-id", content: "Custom" },
              { id: "no-toc", content: "No toc" },
              { id: "hello-code-em-link--1", content: "Hello `code` *em* link" },
            ],
            contents: [],
          },
          markdown:
            '## Hello `code` *em* [link](/x) <Badge text="hi" /> [#hello-code-em-link-]\n\n## Custom [#my-id]\n\n## No toc [#no-toc]\n\n## Only toc [#only-toc]\n\n## Hello `code` *em* [link](/x) <Badge text="hi" /> [#hello-code-em-link--1]\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a footnote reference is part of a heading's title", async () => {
    const page: PageCase = { source: "## Title[^1]\n\n[^1]: Note.\n\n" };
    const expected = {
      pages: [
        {
          html: '<h2 id="title">Title<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref aria-describedby="footnote-label">1</a></sup></h2><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-1"><p>Note. <a data-c="a" href="#user-content-fnref-1" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">↩</a></p></li></ol></section>',
          toc: [{ title: "Title", depth: 2, url: "#title" }],
          structuredData: {
            headings: [{ id: "title", content: "Title[^1]" }],
            contents: [{ heading: "title", content: "Note." }],
          },
          markdown: "## Title[^1] [#title]\n\n[^1]: Note.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("inline code and an escape in a heading", async () => {
    const page: PageCase = { source: "## `a<b>` \\* star\n\n" };
    const expected = {
      pages: [
        {
          html: '<h2 id="ab--star"><code>a&lt;b&gt;</code> * star</h2>',
          toc: [
            {
              title: [{ type: "code", children: ["a<b>"] }, " * star"],
              depth: 2,
              url: "#ab--star",
            },
          ],
          structuredData: {
            headings: [{ id: "ab--star", content: "`a<b>` \\* star" }],
            contents: [],
          },
          markdown: "## `a<b>` \\* star [#ab--star]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a component in a heading is imported and kept in its title", async () => {
    const page: PageCase = {
      source: '## With <Badge text="x" /> badge\n\n## Trailing <Badge />\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="with--badge">With <span data-c="Badge" text="x"></span> badge</h2><h2 id="trailing-">Trailing <span data-c="Badge"></span></h2>',
          toc: [
            {
              title: [
                "With ",
                { type: "component", name: "Badge", props: { text: "x" }, children: [] },
                " badge",
              ],
              depth: 2,
              url: "#with--badge",
            },
            {
              title: ["Trailing ", { type: "component", name: "Badge", props: {}, children: [] }],
              depth: 2,
              url: "#trailing-",
            },
          ],
          structuredData: {
            headings: [
              { id: "with--badge", content: "With  badge" },
              { id: "trailing-", content: "Trailing" },
            ],
            contents: [],
          },
          markdown:
            '## With <Badge text="x" /> badge [#with--badge]\n\n## Trailing <Badge /> [#trailing-]\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a value in a heading gives its id and title for each value", async () => {
    const page: PageCase = {
      source: "## Deploy on {{ framework }}\n\n## Same\n\n## Same\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="deploy-on-astro">Deploy on astro</h2><h2 id="same">Same</h2><h2 id="same-1">Same</h2>',
          toc: [
            { title: "Deploy on astro", url: "#deploy-on-astro", depth: 2 },
            { title: "Same", url: "#same", depth: 2 },
            { title: "Same", url: "#same-1", depth: 2 },
          ],
          structuredData: {
            headings: [
              { id: "deploy-on-astro", content: "Deploy on astro" },
              { id: "same", content: "Same" },
              { id: "same-1", content: "Same" },
            ],
            contents: [],
          },
          markdown:
            "## Deploy on astro [#deploy-on-astro]\n\n## Same [#same]\n\n## Same [#same-1]\n",
        },
        {
          html: '<h2 id="deploy-on-waku">Deploy on waku</h2><h2 id="same">Same</h2><h2 id="same-1">Same</h2>',
          toc: [
            { title: "Deploy on waku", url: "#deploy-on-waku", depth: 2 },
            { title: "Same", url: "#same", depth: 2 },
            { title: "Same", url: "#same-1", depth: 2 },
          ],
          structuredData: {
            headings: [
              { id: "deploy-on-waku", content: "Deploy on waku" },
              { id: "same", content: "Same" },
              { id: "same-1", content: "Same" },
            ],
            contents: [],
          },
          markdown: "## Deploy on waku [#deploy-on-waku]\n\n## Same [#same]\n\n## Same [#same-1]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a heading inside an element is in the toc and the search data", async () => {
    const page: PageCase = {
      source: "## Top\n\n<Callout>\n\n## Inner\n\nInner text\n\n</Callout>\n\nAfter\n",
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="top">Top</h2><aside data-c="Callout"><h2 id="inner">Inner</h2><p>Inner text</p></aside><p>After</p>',
          toc: [
            { title: "Top", url: "#top", depth: 2 },
            { title: "Inner", url: "#inner", depth: 2 },
          ],
          structuredData: {
            headings: [
              { id: "top", content: "Top" },
              { id: "inner", content: "Inner" },
            ],
            contents: [
              { heading: "inner", content: "Inner text" },
              { heading: "inner", content: "After" },
            ],
          },
          markdown:
            "## Top [#top]\n\n<Callout>\n## Inner [#inner]\n\nInner text\n</Callout>\n\nAfter\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });
});

describe("branches, loops and components in the outputs, for each value of the props", () => {
  test("a one-line element with `v-if` is a record on its condition", async () => {
    const page: PageCase = {
      source:
        "## Install\n\n<Callout v-if=\"framework === 'astro'\">Astro needs its Vue integration.</Callout>\n\nDone.\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="install">Install</h2><aside data-c="Callout">Astro needs its Vue integration.</aside><p>Done.</p>',
          toc: [{ title: "Install", url: "#install", depth: 2 }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [
              {
                heading: "install",
                content: "<Callout>Astro needs its Vue integration.</Callout>",
              },
              { heading: "install", content: "Done." },
            ],
          },
          markdown:
            "## Install [#install]\n\n<Callout>Astro needs its Vue integration.</Callout>\n\nDone.\n",
        },
        {
          html: '<h2 id="install">Install</h2><p>Done.</p>',
          toc: [{ title: "Install", url: "#install", depth: 2 }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [{ heading: "install", content: "Done." }],
          },
          markdown: "## Install [#install]\n\nDone.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("each arm of a one-line chain is a record on its own condition", async () => {
    const page: PageCase = {
      source:
        "## Install\n\n<Callout v-if=\"framework === 'astro'\">Astro A.</Callout>\n<Callout v-else>Other B.</Callout>\n\nDone.\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="install">Install</h2><aside data-c="Callout">Astro A.</aside><p>Done.</p>',
          toc: [{ title: "Install", depth: 2, url: "#install" }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [
              {
                heading: "install",
                content: "<Callout>Astro A.</Callout>",
              },
              { heading: "install", content: "Done." },
            ],
          },
          markdown: "## Install [#install]\n\n<Callout>Astro A.</Callout>\n\nDone.\n",
        },
        {
          html: '<h2 id="install">Install</h2><aside data-c="Callout">Other B.</aside><p>Done.</p>',
          toc: [{ title: "Install", depth: 2, url: "#install" }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [
              { heading: "install", content: "<Callout>Other B.</Callout>" },
              { heading: "install", content: "Done." },
            ],
          },
          markdown: "## Install [#install]\n\n<Callout>Other B.</Callout>\n\nDone.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an element with `v-if` on lines of its own is a block of the branch", async () => {
    const page: PageCase = {
      source:
        "Intro.\n\n<Callout v-if=\"framework === 'astro'\">\nAstro block.\n</Callout>\n\nEnd.\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<p>Intro.</p><aside data-c="Callout"><p>Astro block.</p></aside><p>End.</p>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Intro." }, { content: "Astro block." }, { content: "End." }],
          },
          markdown: "Intro.\n\n<Callout>\nAstro block.\n</Callout>\n\nEnd.\n",
        },
        {
          html: "<p>Intro.</p><p>End.</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Intro." }, { content: "End." }] },
          markdown: "Intro.\n\nEnd.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an inline element with `v-if` at the start of a paragraph leaves the rest of it", async () => {
    const page: PageCase = {
      source:
        "## Install\n\n<code v-if=\"framework === 'astro'\">astro x</code> then the rest.\n\nDone.\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="install">Install</h2><p><code>astro x</code> then the rest.</p><p>Done.</p>',
          toc: [{ title: "Install", url: "#install", depth: 2 }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [
              { heading: "install", content: "astro x then the rest." },
              { heading: "install", content: "Done." },
            ],
          },
          markdown: "## Install [#install]\n\n<code>astro x</code> then the rest.\n\nDone.\n",
        },
        {
          html: '<h2 id="install">Install</h2><p> then the rest.</p><p>Done.</p>',
          toc: [{ title: "Install", url: "#install", depth: 2 }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [
              { heading: "install", content: "then the rest." },
              { heading: "install", content: "Done." },
            ],
          },
          markdown: "## Install [#install]\n\nthen the rest.\n\nDone.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an inline element with `v-if` inside a paragraph leaves the rest of it", async () => {
    const page: PageCase = {
      source: "## Install\n\nRun <code v-if=\"framework === 'astro'\">astro x</code> then.\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="install">Install</h2><p>Run <code>astro x</code> then.</p>',
          toc: [{ title: "Install", url: "#install", depth: 2 }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [{ heading: "install", content: "Run astro x then." }],
          },
          markdown: "## Install [#install]\n\nRun <code>astro x</code> then.\n",
        },
        {
          html: '<h2 id="install">Install</h2><p>Run  then.</p>',
          toc: [{ title: "Install", url: "#install", depth: 2 }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [{ heading: "install", content: "Run then." }],
          },
          markdown: "## Install [#install]\n\nRun  then.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a `<template v-if>` holds a heading and its text", async () => {
    const page: PageCase = {
      source:
        "## A\n\n<template v-if=\"framework === 'astro'\">\n\n## Astro only\n\nAstro text.\n\n</template>\n\nEnd.\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="a">A</h2><h2 id="astro-only">Astro only</h2><p>Astro text.</p><p>End.</p>',
          toc: [
            { title: "A", url: "#a", depth: 2 },
            { title: "Astro only", url: "#astro-only", depth: 2 },
          ],
          structuredData: {
            headings: [
              { id: "a", content: "A" },
              { id: "astro-only", content: "Astro only" },
            ],
            contents: [
              { heading: "astro-only", content: "Astro text." },
              { heading: "astro-only", content: "End." },
            ],
          },
          markdown: "## A [#a]\n\n## Astro only [#astro-only]\n\nAstro text.\n\nEnd.\n",
        },
        {
          html: '<h2 id="a">A</h2><p>End.</p>',
          toc: [{ title: "A", url: "#a", depth: 2 }],
          structuredData: {
            headings: [{ id: "a", content: "A" }],
            contents: [{ heading: "a", content: "End." }],
          },
          markdown: "## A [#a]\n\nEnd.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a chain of `v-if`, `v-else-if` and `v-else`", async () => {
    const page: PageCase = {
      source:
        "<template v-if=\"framework === 'astro'\">\n\n## A\n\n</template>\n<template v-else-if=\"framework === 'waku'\">\n\n## W\n\n</template>\n<template v-else>\n\n## E\n\n</template>\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="a">A</h2>',
          toc: [{ title: "A", url: "#a", depth: 2 }],
          structuredData: { headings: [{ id: "a", content: "A" }], contents: [] },
          markdown: "## A [#a]\n",
        },
        {
          html: '<h2 id="w">W</h2>',
          toc: [{ title: "W", url: "#w", depth: 2 }],
          structuredData: { headings: [{ id: "w", content: "W" }], contents: [] },
          markdown: "## W [#w]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a chain is read across a comment", async () => {
    const page: PageCase = {
      source:
        "<template v-if=\"framework === 'astro'\">\n\n## A\n\n</template>\n<!-- c -->\n<template v-else>\n\n## E\n\n</template>\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="a">A</h2>',
          toc: [{ title: "A", url: "#a", depth: 2 }],
          structuredData: { headings: [{ id: "a", content: "A" }], contents: [] },
          markdown: "## A [#a]\n",
        },
        {
          html: '<h2 id="e">E</h2>',
          toc: [{ title: "E", url: "#e", depth: 2 }],
          structuredData: { headings: [{ id: "e", content: "E" }], contents: [] },
          markdown: "## E [#e]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a chain is read across a blank line", async () => {
    const page: PageCase = {
      source:
        "<template v-if=\"framework === 'astro'\">\n\n## A\n\n</template>\n\n<template v-else>\n\n## E\n\n</template>\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="a">A</h2>',
          toc: [{ title: "A", url: "#a", depth: 2 }],
          structuredData: { headings: [{ id: "a", content: "A" }], contents: [] },
          markdown: "## A [#a]\n",
        },
        {
          html: '<h2 id="e">E</h2>',
          toc: [{ title: "E", url: "#e", depth: 2 }],
          structuredData: { headings: [{ id: "e", content: "E" }], contents: [] },
          markdown: "## E [#e]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("nested branches", async () => {
    const page: PageCase = {
      source:
        "<template v-if=\"framework !== 'x'\">\n\n<template v-if=\"framework === 'astro'\">\n\n## Deep\n\nDeep text\n\n</template>\n\n</template>\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="deep">Deep</h2><p>Deep text</p>',
          toc: [{ title: "Deep", url: "#deep", depth: 2 }],
          structuredData: {
            headings: [{ id: "deep", content: "Deep" }],
            contents: [{ heading: "deep", content: "Deep text" }],
          },
          markdown: "## Deep [#deep]\n\nDeep text\n",
        },
        { html: "", toc: [], structuredData: { headings: [], contents: [] }, markdown: "" },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a component with `v-if` is written by its form when it renders", async () => {
    const page: PageCase = {
      source: "<Callout v-if=\"framework === 'astro'\">\n\n## In callout\n\nText\n\n</Callout>\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><h2 id="in-callout">In callout</h2><p>Text</p></aside>',
          toc: [{ title: "In callout", url: "#in-callout", depth: 2 }],
          structuredData: {
            headings: [{ id: "in-callout", content: "In callout" }],
            contents: [{ heading: "in-callout", content: "Text" }],
          },
          markdown: "<Callout>\n## In callout [#in-callout]\n\nText\n</Callout>\n",
        },
        { html: "", toc: [], structuredData: { headings: [], contents: [] }, markdown: "" },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an included file inside a branch", async () => {
    const page: PageCase = {
      source:
        "## Top\n\n<template v-if=\"framework === 'astro'\">\n\n<include>./_part.md</include>\n\n</template>\n\nEnd.\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
      files: { "_part.md": "## Part heading\n\nPart text.\n\n## Second\n\nS text.\n" },
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="top">Top</h2><h2 id="part-heading">Part heading</h2><p>Part text.</p><h2 id="second">Second</h2><p>S text.</p><p>End.</p>',
          toc: [
            { title: "Top", url: "#top", depth: 2 },
            { title: "Part heading", url: "#part-heading", depth: 2 },
            { title: "Second", url: "#second", depth: 2 },
          ],
          structuredData: {
            headings: [
              { id: "top", content: "Top" },
              { id: "part-heading", content: "Part heading" },
              { id: "second", content: "Second" },
            ],
            contents: [
              { heading: "part-heading", content: "Part text." },
              { heading: "second", content: "S text." },
              { heading: "second", content: "End." },
            ],
          },
          markdown:
            "## Top [#top]\n\n## Part heading [#part-heading]\n\nPart text.\n\n## Second [#second]\n\nS text.\n\nEnd.\n",
        },
        {
          html: '<h2 id="top">Top</h2><p>End.</p>',
          toc: [{ title: "Top", url: "#top", depth: 2 }],
          structuredData: {
            headings: [{ id: "top", content: "Top" }],
            contents: [{ heading: "top", content: "End." }],
          },
          markdown: "## Top [#top]\n\nEnd.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a branch the server can't evaluate is written as it is", async () => {
    const page: PageCase = {
      source:
        '<template v-if="count > 1">\n\n## Maybe\n\n</template>\n\n<script setup>\nconst count = 2;\n</script>\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="maybe">Maybe</h2>',
          toc: [{ title: "Maybe", url: "#maybe", depth: 2 }],
          structuredData: { headings: [{ id: "maybe", content: "Maybe" }], contents: [] },
          markdown: "## Maybe [#maybe]\n",
        },
        {
          html: '<h2 id="maybe">Maybe</h2>',
          toc: [{ title: "Maybe", url: "#maybe", depth: 2 }],
          structuredData: { headings: [{ id: "maybe", content: "Maybe" }], contents: [] },
          markdown: "## Maybe [#maybe]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("`v-show` hides the content but keeps it in the outputs", async () => {
    const page: PageCase = {
      source: "<div v-show=\"framework === 'astro'\">\n\n## Shown\n\n</div>\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<div><h2 id="shown">Shown</h2></div>',
          toc: [{ title: "Shown", url: "#shown", depth: 2 }],
          structuredData: { headings: [{ id: "shown", content: "Shown" }], contents: [] },
          markdown: "<div>\n## Shown [#shown]\n</div>\n",
        },
        {
          html: '<div style="display:none"><h2 id="shown">Shown</h2></div>',
          toc: [{ title: "Shown", url: "#shown", depth: 2 }],
          structuredData: { headings: [{ id: "shown", content: "Shown" }], contents: [] },
          markdown: "<div>\n## Shown [#shown]\n</div>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a loop with an index", async () => {
    const page: PageCase = {
      source:
        "<template v-for=\"(item, i) in ['x','y']\">\n\n- {{ i }} {{ item }}\n\n</template>\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: "<ul><li>0 x</li></ul><ul><li>1 y</li></ul>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "0 x" }, { content: "1 y" }] },
          markdown: "- 0 x\n\n- 1 y\n",
        },
        {
          html: "<ul><li>0 x</li></ul><ul><li>1 y</li></ul>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "0 x" }, { content: "1 y" }] },
          markdown: "- 0 x\n\n- 1 y\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a loop that destructures its items", async () => {
    const page: PageCase = {
      source: '<template v-for="{ a, b } in [{a:1,b:2}]">\n\n{{ a }}-{{ b }}\n\n</template>\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: "<p>1-2</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "1-2" }] },
          markdown: "1-2\n",
        },
        {
          html: "<p>1-2</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "1-2" }] },
          markdown: "1-2\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a scoped slot writes its props in the Markdown", async () => {
    const page: PageCase = {
      source:
        '<Pair>\n  <template #left="{ side }">L {{ side }}</template>\n\n  Right {{ framework }}.\n</Pair>\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }],
    };
    const result = await buildPage(page);
    if (!("pages" in result)) throw new Error(JSON.stringify(result));
    expect(result.pages[0]!.markdown).toBe("L L | Right astro.\n");
  });

  test("a component with a named slot", async () => {
    const page: PageCase = {
      source:
        '<Card :title="framework">\n  <template #icon>I</template>\n\n  Body **b** {{ framework }}\n</Card>\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="Card" title="astro"><span data-slot="icon">I</span><p>Body <strong>b</strong> astro</p></div>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "I" }, { content: "Body **b** astro" }],
          },
          markdown:
            '<Card title="astro">\n<template #icon>\nI\n</template>\n\nBody **b** astro\n</Card>\n',
        },
        {
          html: '<div data-c="Card" title="waku"><span data-slot="icon">I</span><p>Body <strong>b</strong> waku</p></div>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "I" }, { content: "Body **b** waku" }],
          },
          markdown:
            '<Card title="waku">\n<template #icon>\nI\n</template>\n\nBody **b** waku\n</Card>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a component with a form writes its Markdown and its search text", async () => {
    const page: PageCase = {
      source:
        '<Note title="Hi">Read this {{ framework }}.</Note>\n\n<Note :title="framework" />\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: "<blockquote>HiRead this astro.</blockquote><blockquote>astro</blockquote>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Note: Hi (Read this astro.)" }, { content: "Note: astro" }],
          },
          markdown: "> **Hi**\n>\n> Read this astro.\n\n> **astro**\n",
        },
        {
          html: "<blockquote>HiRead this waku.</blockquote><blockquote>waku</blockquote>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Note: Hi (Read this waku.)" }, { content: "Note: waku" }],
          },
          markdown: "> **Hi**\n>\n> Read this waku.\n\n> **waku**\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("search keeps `Card` and `File` as tags, as Fumadocs does", async () => {
    const page: PageCase = {
      source: '<Card title="x" href="/y">Body *em*</Card>\n\n<File name="a.ts" />\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="Card" title="x" href="/y">Body <em>em</em></div><span data-c="File" name="a.ts"></span>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: '<Card title="x" href="/y">Body *em*</Card>' },
              { content: '<File name="a.ts" />' },
            ],
          },
          markdown: '<Card title="x" href="/y">Body *em*</Card>\n\n<File name="a.ts" />\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("values in the cells of a table", async () => {
    const page: PageCase = {
      source: "| a | b |\n| - | - |\n| {{ framework }} | x |\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: "<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>astro</td><td>x</td></tr></tbody></table>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: "| a     | b   |\n| ----- | --- |\n| astro | x   |", table: "table-0" },
            ],
          },
          markdown: "| a     | b   |\n| ----- | --- |\n| astro | x   |\n",
        },
        {
          html: "<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>waku</td><td>x</td></tr></tbody></table>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: "| a    | b   |\n| ---- | --- |\n| waku | x   |", table: "table-0" },
            ],
          },
          markdown: "| a    | b   |\n| ---- | --- |\n| waku | x   |\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a component in a cell of a table", async () => {
    const page: PageCase = {
      source: '| a | b |\n| - | - |\n| <Badge :text="framework" /> | x |\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td><span data-c="Badge" text="astro"></span></td><td>x</td></tr></tbody></table>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: "| a   | b   |\n| --- | --- |\n|     | x   |", table: "table-0" },
            ],
          },
          markdown:
            '| a                      | b   |\n| ---------------------- | --- |\n| <Badge text="astro" /> | x   |\n',
        },
        {
          html: '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td><span data-c="Badge" text="waku"></span></td><td>x</td></tr></tbody></table>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: "| a   | b   |\n| --- | --- |\n|     | x   |", table: "table-0" },
            ],
          },
          markdown:
            '| a                     | b   |\n| --------------------- | --- |\n| <Badge text="waku" /> | x   |\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a quote is one record with its source", async () => {
    const page: PageCase = { source: "> a quote\n> line two\n\nTail.\n" };
    const expected = {
      pages: [
        {
          html: "<blockquote><p>a quote line two</p></blockquote><p>Tail.</p>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "> a quote\n> line two" }, { content: "Tail." }],
          },
          markdown: "> a quote\n> line two\n\nTail.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });
});

describe("steps and code tabs", () => {
  test("steps from headings with `[step]`", async () => {
    const page: PageCase = {
      options: fumadocs,
      source: "### One [step]\n\na\n\n### Two [step]\n\nb\n\n## Other\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<ol data-c="Steps"><div data-c="Step"><h3 id="one">One</h3><p>a</p></div><div data-c="Step"><h3 id="two">Two</h3><p>b</p></div></ol><h2 id="other">Other</h2>',
          toc: [
            { title: "One", url: "#one", depth: 3, _step: 1 },
            { title: "Two", url: "#two", depth: 3, _step: 2 },
            { title: "Other", url: "#other", depth: 2 },
          ],
          structuredData: {
            headings: [
              { id: "one", content: "One" },
              { id: "two", content: "Two" },
              { id: "other", content: "Other" },
            ],
            contents: [
              { heading: "one", content: "a" },
              { heading: "two", content: "b" },
            ],
          },
          markdown: "### One [#one]\n\na\n\n### Two [#two]\n\nb\n\n## Other [#other]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a step in a branch belongs to the list around it", async () => {
    const page: PageCase = {
      options: fumadocs,
      source:
        "### One [step]\n\na\n\n<template v-if=\"framework === 'astro'\">\n\n### Two [step]\n\nb\n\n</template>\n\n### Three [step]\n\nc\n\n",
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<ol data-c="Steps"><div data-c="Step"><h3 id="one">One</h3><p>a</p></div><div data-c="Step"><h3 id="two">Two</h3><p>b</p></div><div data-c="Step"><h3 id="three">Three</h3><p>c</p></div></ol>',
          toc: [
            { title: "One", url: "#one", depth: 3, _step: 1 },
            { title: "Two", url: "#two", depth: 3, _step: 2 },
            { title: "Three", url: "#three", depth: 3, _step: 3 },
          ],
          structuredData: {
            headings: [
              { id: "one", content: "One" },
              { id: "two", content: "Two" },
              { id: "three", content: "Three" },
            ],
            contents: [
              { heading: "one", content: "a" },
              { heading: "two", content: "b" },
              { heading: "three", content: "c" },
            ],
          },
          markdown: "### One [#one]\n\na\n\n### Two [#two]\n\nb\n\n### Three [#three]\n\nc\n",
        },
        {
          html: '<ol data-c="Steps"><div data-c="Step"><h3 id="one">One</h3><p>a</p></div><div data-c="Step"><h3 id="three">Three</h3><p>c</p></div></ol>',
          toc: [
            { title: "One", url: "#one", depth: 3, _step: 1 },
            { title: "Three", url: "#three", depth: 3, _step: 2 },
          ],
          structuredData: {
            headings: [
              { id: "one", content: "One" },
              { id: "three", content: "Three" },
            ],
            contents: [
              { heading: "one", content: "a" },
              { heading: "three", content: "c" },
            ],
          },
          markdown: "### One [#one]\n\na\n\n### Three [#three]\n\nc\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a list of steps inside a step", async () => {
    const page: PageCase = {
      options: fumadocs,
      source: "### One [step]\n\n- a\n  - b\n\n### Two [step]\n\nText[^1]\n\n[^1]: n\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<ol data-c="Steps"><div data-c="Step"><h3 id="one">One</h3><ul><li>a <ul><li>b</li></ul></li></ul></div><div data-c="Step"><h3 id="two">Two</h3><p>Text<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref aria-describedby="footnote-label">1</a></sup></p></div></ol><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-1"><p>n <a data-c="a" href="#user-content-fnref-1" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">↩</a></p></li></ol></section>',
          toc: [
            { title: "One", url: "#one", depth: 3, _step: 1 },
            { title: "Two", url: "#two", depth: 3, _step: 2 },
          ],
          structuredData: {
            headings: [
              { id: "one", content: "One" },
              { id: "two", content: "Two" },
            ],
            contents: [
              { heading: "one", content: "a" },
              { heading: "one", content: "b" },
              { heading: "two", content: "Text[^1]" },
              { heading: "two", content: "n" },
            ],
          },
          markdown: "### One [#one]\n\n- a\n  - b\n\n### Two [#two]\n\nText[^1]\n\n[^1]: n\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("`<Steps>` and `<Step>` written as components", async () => {
    const page: PageCase = {
      options: fumadocs,
      source: "<Steps>\n<Step>\n\n### Install\n\nRun.\n\n</Step>\n</Steps>\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<ol data-c="Steps"><div data-c="Step"><h3 id="install">Install</h3><p>Run.</p></div></ol>',
          toc: [{ title: "Install", url: "#install", depth: 3 }],
          structuredData: {
            headings: [{ id: "install", content: "Install" }],
            contents: [{ heading: "install", content: "Run." }],
          },
          markdown: "<Steps>\n<Step>\n### Install [#install]\n\nRun.\n</Step>\n</Steps>\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("code blocks with a tab are tabs", async () => {
    const page: PageCase = {
      options: fumadocs,
      source: '```ts tab="TS"\nconst a: number = 1;\n```\n\n```js tab="JS"\nconst a = 1;\n```\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="CodeBlockTabs" defaultvalue="TS"><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TS">TS</div><div data-c="CodeBlockTabsTrigger" value="JS">JS</div></div><div data-c="CodeBlockTab" value="TS"><pre>const a: number = 1;</pre></div><div data-c="CodeBlockTab" value="JS"><pre>const a = 1;</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown:
            '```ts tab="TS"\nconst a: number = 1;\n```\n\n```js tab="JS"\nconst a = 1;\n```\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a tab in a branch renders with its branch", async () => {
    const page: PageCase = {
      options: fumadocs,
      source:
        '```ts tab="TS"\nconst a = 1;\n```\n\n<template v-if="framework === \'astro\'">\n\n```js tab="Astro"\nconst b = 1;\n```\n\n</template>\n\n```js tab="JS"\nconst c = 1;\n```\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="CodeBlockTabs" defaultvalue="TS"><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TS">TS</div><div data-c="CodeBlockTabsTrigger" value="Astro">Astro</div><div data-c="CodeBlockTabsTrigger" value="JS">JS</div></div><div data-c="CodeBlockTab" value="TS"><pre>const a = 1;</pre></div><div data-c="CodeBlockTab" value="Astro"><pre>const b = 1;</pre></div><div data-c="CodeBlockTab" value="JS"><pre>const c = 1;</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown:
            '```ts tab="TS"\nconst a = 1;\n```\n\n```js tab="Astro"\nconst b = 1;\n```\n\n```js tab="JS"\nconst c = 1;\n```\n',
        },
        {
          html: '<div data-c="CodeBlockTabs" defaultvalue="TS"><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TS">TS</div><div data-c="CodeBlockTabsTrigger" value="JS">JS</div></div><div data-c="CodeBlockTab" value="TS"><pre>const a = 1;</pre></div><div data-c="CodeBlockTab" value="JS"><pre>const c = 1;</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: '```ts tab="TS"\nconst a = 1;\n```\n\n```js tab="JS"\nconst c = 1;\n```\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("code blocks with tabs inside `Tabs`", async () => {
    const page: PageCase = {
      options: fumadocs,
      source:
        '<Tabs :items="[\'TS\',\'JS\']">\n\n```ts tab="TS"\na\n```\n\n```js tab="JS"\nb\n```\n\n</Tabs>\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="Tabs" items="[&quot;TS&quot;,&quot;JS&quot;]"><div data-c="Tab" value="TS"><pre>a</pre></div><div data-c="Tab" value="JS"><pre>b</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown:
            '<Tabs :items=\'["TS","JS"]\'>\n```ts tab="TS"\na\n```\n\n```js tab="JS"\nb\n```\n</Tabs>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("code blocks with tabs inside `CodeBlockTabs`", async () => {
    const page: PageCase = {
      options: fumadocs,
      source:
        '<CodeBlockTabs groupId="g" persist>\n\n```ts tab="TS"\na\n```\n\n```js tab="JS"\nb\n```\n\n</CodeBlockTabs>\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="CodeBlockTabs" groupid="g" persist><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TS">TS</div><div data-c="CodeBlockTabsTrigger" value="JS">JS</div></div><div data-c="CodeBlockTab" value="TS"><pre>a</pre></div><div data-c="CodeBlockTab" value="JS"><pre>b</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown:
            '<CodeBlockTabs groupId="g" persist>\n```ts tab="TS"\na\n```\n\n```js tab="JS"\nb\n```\n</CodeBlockTabs>\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("`tab-group` persists the tabs of a group", async () => {
    const page: PageCase = {
      options: fumadocs,
      source: '```ts tab="TS" tab-group="lang"\na\n```\n\n```js tab="JS"\nb\n```\n\n',
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="CodeBlockTabs" defaultvalue="TS" groupid="lang" persist><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TS">TS</div><div data-c="CodeBlockTabsTrigger" value="JS">JS</div></div><div data-c="CodeBlockTab" value="TS"><pre>a</pre></div><div data-c="CodeBlockTab" value="JS"><pre>b</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: '```ts tab="TS" tab-group="lang"\na\n```\n\n```js tab="JS"\nb\n```\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an `npm` block is tabs of package managers", async () => {
    const page: PageCase = {
      options: fumadocs,
      source: "```npm\nnpm i vuesho\n```\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="CodeBlockTabs" defaultvalue="npm"><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="npm">npm</div><div data-c="CodeBlockTabsTrigger" value="pnpm">pnpm</div><div data-c="CodeBlockTabsTrigger" value="yarn">yarn</div><div data-c="CodeBlockTabsTrigger" value="bun">bun</div></div><div data-c="CodeBlockTab" value="npm"><pre>npm i vuesho</pre></div><div data-c="CodeBlockTab" value="pnpm"><pre>pnpm add vuesho</pre></div><div data-c="CodeBlockTab" value="yarn"><pre>yarn add vuesho</pre></div><div data-c="CodeBlockTab" value="bun"><pre>bun add vuesho</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: "```npm\nnpm i vuesho\n```\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("the meta and the notations of a code block", async () => {
    const page: PageCase = {
      options: fumadocs,
      source:
        '```ts title="a.ts" lineNumbers=5 noCopy\nconst a = 1; // [!code highlight]\nconst b = 2; // [!code ++]\n```\n\n',
    };
    const expected = {
      pages: [
        {
          html: "<pre>const a = 1; \nconst b = 2; </pre>",
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown:
            '```ts title="a.ts" lineNumbers=5 noCopy\nconst a = 1; // [!code highlight]\nconst b = 2; // [!code ++]\n```\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("inline code with a language", async () => {
    const page: PageCase = {
      options: fumadocs,
      source: "Call `console.log(1){:js}` now.\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<p>Call <code class="shiki"><span style="--shiki-dark:#e1e4e8;--shiki-light:#24292e">console</span><span style="--shiki-dark:#f97583;--shiki-light:#d73a49">.</span><span style="--shiki-dark:#b392f0;--shiki-light:#6f42c1">log</span><span style="--shiki-dark:#79b8ff;--shiki-light:#005cc5">(</span><span style="--shiki-dark:#79b8ff;--shiki-light:#005cc5">1</span><span style="--shiki-dark:#79b8ff;--shiki-light:#005cc5">)</span></code> now.</p>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Call `console.log(1)` now." }] },
          markdown: "Call `console.log(1)` now.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a tab from an included file in a branch", async () => {
    const page: PageCase = {
      options: fumadocs,
      source:
        '```ts tab="TS"\na\n```\n\n<template v-if="framework === \'astro\'">\n\n<include>./_t.md</include>\n\n</template>\n\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
      files: { "_t.md": '```js tab="Inc"\nx\n```\n' },
    };
    const expected = {
      pages: [
        {
          html: '<div data-c="CodeBlockTabs" defaultvalue="TS"><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TS">TS</div><div data-c="CodeBlockTabsTrigger" value="Inc">Inc</div></div><div data-c="CodeBlockTab" value="TS"><pre>a</pre></div><div data-c="CodeBlockTab" value="Inc"><pre>x</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: '```ts tab="TS"\na\n```\n\n```js tab="Inc"\nx\n```\n',
        },
        {
          html: '<div data-c="CodeBlockTabs" defaultvalue="TS"><div data-c="CodeBlockTabsList"><div data-c="CodeBlockTabsTrigger" value="TS">TS</div></div><div data-c="CodeBlockTab" value="TS"><pre>a</pre></div></div>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: '```ts tab="TS"\na\n```\n',
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });
});

describe("includes, footnotes, images and links", () => {
  test("a section of an included file by its heading's id", async () => {
    const page: PageCase = {
      source: "## Top\n\n<include>./_part.md#second</include>\n\nEnd.\n",
      files: { "_part.md": "## Part heading\n\nPart text.\n\n## Second\n\nS text.\n" },
    };
    const expected = {
      pages: [
        {
          html: '<h2 id="top">Top</h2><h2 id="second">Second</h2><p>S text.</p><p>End.</p>',
          toc: [
            { title: "Top", depth: 2, url: "#top" },
            { title: "Second", depth: 2, url: "#second" },
          ],
          structuredData: {
            headings: [
              { id: "top", content: "Top" },
              { id: "second", content: "Second" },
            ],
            contents: [
              { heading: "second", content: "S text." },
              { heading: "second", content: "End." },
            ],
          },
          markdown: "## Top [#top]\n\n## Second [#second]\n\nS text.\n\nEnd.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a section of an included heading keeps its sub-headings, up to a heading of the same or a higher level", async () => {
    const result = await buildPage({
      source: "<include>./_p.md#usage</include>\n\n",
      files: {
        "_p.md":
          "# Guide\n\n## Usage\n\nU text.\n\n### Options\n\nO text.\n\n## Setup\n\nS text.\n",
      },
    });
    if (!("pages" in result)) throw new Error(JSON.stringify(result));
    expect(result.pages[0]!.markdown).toBe(
      "## Usage [#usage]\n\nU text.\n\n### Options [#options]\n\nO text.\n",
    );
  });

  test("a section of an included file by `<section id>`", async () => {
    const page: PageCase = {
      source: "<include>./_p.md#sec</include>\n\n",
      files: { "_p.md": 'Intro\n\n<section id="sec">\n\nSection body\n\n</section>\n\nOut\n' },
    };
    const expected = {
      pages: [
        {
          html: "<p>Section body</p>",
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Section body" }] },
          markdown: "Section body\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a section of an included file is the first in document order, a `<section id>` or a heading", async () => {
    const markdownOf = async (file: string) => {
      const result = await buildPage({
        source: "<include>./_p.md#sec</include>\n\n",
        files: { "_p.md": file },
      });
      if (!("pages" in result)) throw new Error(JSON.stringify(result));
      return result.pages[0]!.markdown;
    };
    expect(
      await markdownOf('<section id="sec">\n\nFirst\n\n</section>\n\n## Sec\n\nSecond\n'),
    ).toBe("First\n");
    expect(
      await markdownOf('## Sec\n\nFirst\n\n<section id="sec">\n\nSecond\n\n</section>\n'),
    ).toBe('## Sec [#sec]\n\nFirst\n\n<section id="sec">\nSecond\n</section>\n');
  });

  test("an included file of another language is a code block", async () => {
    const page: PageCase = {
      source: "<include>./a.ts</include>\n\n",
      files: { "a.ts": "const a = 1; // [!code highlight]\nexport {};\n" },
    };
    const expected = {
      pages: [
        {
          html: "<pre>const a = 1; \nexport {};</pre>",
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: "```ts\nconst a = 1; // [!code highlight]\nexport {};\n```\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an included `.mdx` file is code, as any file but a `.md` one", async () => {
    const page: PageCase = {
      source: "<include>./a.mdx</include>\n\n",
      files: { "a.mdx": "## Part\n\n{{ value }}\n" },
    };
    const expected = {
      pages: [
        {
          html: "<pre>## Part\n\n{{ value }}</pre>",
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: "```mdx\n## Part\n\n{{ value }}\n```\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a region of an included code file", async () => {
    const page: PageCase = {
      source: "<include>./a.ts#one</include>\n\n",
      files: { "a.ts": "// #region one\nconst a = 1;\n// #endregion one\nconst b = 2;\n" },
    };
    const expected = {
      pages: [
        {
          html: "<pre>const a = 1;</pre>",
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: "```ts\nconst a = 1;\n```\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an included file that includes another", async () => {
    const page: PageCase = {
      source: "<include>./_a.md</include>\n\n## After\n\n",
      files: {
        "_a.md": "A text\n\n<include>./_b.md</include>\n",
        "_b.md": "## B heading\n\nB text\n",
      },
    };
    const expected = {
      pages: [
        {
          html: '<p>A text</p><h2 id="b-heading">B heading</h2><p>B text</p><h2 id="after">After</h2>',
          toc: [
            { title: "B heading", depth: 2, url: "#b-heading" },
            { title: "After", depth: 2, url: "#after" },
          ],
          structuredData: {
            headings: [
              { id: "b-heading", content: "B heading" },
              { id: "after", content: "After" },
            ],
            contents: [{ content: "A text" }, { heading: "b-heading", content: "B text" }],
          },
          markdown: "A text\n\n## B heading [#b-heading]\n\nB text\n\n## After [#after]\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an included file that doesn't exist", async () => {
    const page: PageCase = { source: "<include>./nope.md</include>\n\n" };
    const expected = { problems: ["E-INCLUDE@1:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("the footnotes of the page and of an included file are one list", async () => {
    const page: PageCase = {
      source: "Page[^1].\n\n[^1]: Page note.\n\n<include>./_a.md</include>\n\n",
      files: { "_a.md": "Inc[^1].\n\n[^1]: Inc note.\n" },
    };
    const expected = {
      pages: [
        {
          html: '<p>Page<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref aria-describedby="footnote-label">1</a></sup>.</p><p>Inc<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1-2" data-footnote-ref aria-describedby="footnote-label">1</a></sup>.</p><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-1"><p>Inc note. <a data-c="a" href="#user-content-fnref-1" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">↩</a> <a data-c="a" href="#user-content-fnref-1-2" data-footnote-backref aria-label="Back to reference 1-2" class="data-footnote-backref">↩<sup>2</sup></a></p></li></ol></section>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Page[^1]." }, { content: "Inc[^1]." }, { content: "Inc note." }],
          },
          markdown: "Page[^1].\n\nInc[^1].\n\n[^1]: Inc note.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a Markdown file imported as a component is a problem at the import, which names the include", async () => {
    const page: PageCase = {
      source:
        '<P />\n\n<script setup>\nimport P from "./_p.md";\nimport { title } from "./_q.md";\n</script>\n',
      files: { "_p.md": "Text\n", "_q.md": "Text\n" },
    };
    expect(await buildPage(page)).toEqual({ problems: ["E-MARKDOWN-IMPORT@4:1"] });
  });

  test("footnotes are numbered by their first references", async () => {
    const page: PageCase = {
      source: "Text[^1] and[^2].\n\n[^1]: One.\n[^2]: Two *em*.\n\n## H\n\nAgain[^1].\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<p>Text<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref aria-describedby="footnote-label">1</a></sup> and<sup><a data-c="a" href="#user-content-fn-2" id="user-content-fnref-2" data-footnote-ref aria-describedby="footnote-label">2</a></sup>.</p><h2 id="h">H</h2><p>Again<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1-2" data-footnote-ref aria-describedby="footnote-label">1</a></sup>.</p><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-1"><p>One. <a data-c="a" href="#user-content-fnref-1" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">↩</a> <a data-c="a" href="#user-content-fnref-1-2" data-footnote-backref aria-label="Back to reference 1-2" class="data-footnote-backref">↩<sup>2</sup></a></p></li><li id="user-content-fn-2"><p>Two <em>em</em>. <a data-c="a" href="#user-content-fnref-2" data-footnote-backref aria-label="Back to reference 2" class="data-footnote-backref">↩</a></p></li></ol></section>',
          toc: [{ title: "H", url: "#h", depth: 2 }],
          structuredData: {
            headings: [{ id: "h", content: "H" }],
            contents: [
              { content: "Text[^1] and[^2]." },
              { heading: "h", content: "Again[^1]." },
              { heading: "h", content: "One." },
              { heading: "h", content: "Two *em*." },
            ],
          },
          markdown:
            "Text[^1] and[^2].\n\n## H [#h]\n\nAgain[^1].\n\n[^1]: One.\n\n[^2]: Two *em*.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an inline footnote", async () => {
    const page: PageCase = { source: "Text^[inline note] here.\n\n" };
    const expected = {
      pages: [
        {
          html: '<p>Text<sup><a data-c="a" href="#user-content-fn-inline%201" id="user-content-fnref-inline%201" data-footnote-ref aria-describedby="footnote-label">1</a></sup> here.</p><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-inline%201"><p>inline note <a data-c="a" href="#user-content-fnref-inline%201" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">↩</a></p></li></ol></section>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Text[^1] here." }, { content: "inline note" }],
          },
          markdown: "Text[^1] here.\n\n[^1]: inline note\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a footnote reference inside an element", async () => {
    const page: PageCase = { source: "<Callout>\nText[^1].\n</Callout>\n\n[^1]: Note.\n\n" };
    const expected = {
      pages: [
        {
          html: '<aside data-c="Callout"><p>Text<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref aria-describedby="footnote-label">1</a></sup>.</p></aside><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-1"><p>Note. <a data-c="a" href="#user-content-fnref-1" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">↩</a></p></li></ol></section>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Text[^1]." }, { content: "Note." }],
          },
          markdown: "<Callout>\nText[^1].\n</Callout>\n\n[^1]: Note.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a footnote definition inside an element", async () => {
    const page: PageCase = {
      source: "Text[^1].\n\n<Callout>\n\n[^1]: Note in callout.\n\n</Callout>\n\n",
    };
    const expected = {
      pages: [
        {
          html: '<p>Text<sup><a data-c="a" href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref aria-describedby="footnote-label">1</a></sup>.</p><aside data-c="Callout"></aside><section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Footnotes</h2><ol><li id="user-content-fn-1"><p>Note in callout. <a data-c="a" href="#user-content-fnref-1" data-footnote-backref aria-label="Back to reference 1" class="data-footnote-backref">↩</a></p></li></ol></section>',
          toc: [],
          structuredData: {
            headings: [],
            contents: [
              { content: "Text[^1]." },
              { content: "<Callout />" },
              { content: "Note in callout." },
            ],
          },
          markdown: "Text[^1].\n\n<Callout />\n\n[^1]: Note in callout.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("images next to the page and of the site", async () => {
    const page: PageCase = { source: "![Logo](/logo.svg)\n\n" };
    const expected = {
      pages: [
        {
          html: '<p><img alt="Logo" src="/logo.svg"></p>',
          toc: [],
          structuredData: { headings: [], contents: [] },
          markdown: "![Logo](/logo.svg)\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an image that doesn't exist", async () => {
    const page: PageCase = { source: "![A](./a.png)\n\n", files: { "a.png": "x" } };
    const expected = { problems: ["E-IMAGE-SIZE@1:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an image whose path has a malformed escape", async () => {
    const page: PageCase = { source: "![A](./%E0%A4%A.png)\n\n" };
    const expected = { problems: ["E-IMAGE-SIZE@1:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("an external image whose URL isn't one", async () => {
    const page: PageCase = { source: "![A](https://%zz/a.png)\n\n" };
    const expected = { problems: ["E-IMAGE-SIZE@1:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a link to another Markdown file", async () => {
    const page: PageCase = {
      source: "[Other](./other.md#sec) and [Site](/about)\n\n",
      files: { "other.md": "# x\n" },
    };
    const expected = {
      pages: [
        {
          html: '<p><a data-c="a" href="./other.md#sec">Other</a> and <a data-c="a" href="/about">Site</a></p>',
          toc: [],
          structuredData: { headings: [], contents: [{ content: "Other and Site" }] },
          markdown: "[Other](./other.md#sec) and [Site](/about)\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
  });
});

describe("the props, line ranges and components of includes", () => {
  const greeting =
    '<script setup lang="ts">\ndefineProps<{ framework: string }>();\n</script>\n\n## Deploy on {{ framework }}\n\nHello from **{{ framework }}**.\n';

  test("each include gives its file props, which its headings, their ids, search and Markdown read", async () => {
    const page: PageCase = {
      source:
        '<include framework="Vercel">./_greeting.md</include>\n\n<include :framework="name">./_greeting.md</include>\n',
      params: ["name"],
      props: [{ name: "Netlify" }],
      files: { "_greeting.md": greeting },
    };
    expect(await buildPage(page)).toEqual({
      pages: [
        {
          html: '<h2 id="deploy-on-vercel">Deploy on Vercel</h2><p>Hello from <strong>Vercel</strong>.</p><h2 id="deploy-on-netlify">Deploy on Netlify</h2><p>Hello from <strong>Netlify</strong>.</p>',
          toc: [
            { title: "Deploy on Vercel", depth: 2, url: "#deploy-on-vercel" },
            { title: "Deploy on Netlify", depth: 2, url: "#deploy-on-netlify" },
          ],
          structuredData: {
            headings: [
              { id: "deploy-on-vercel", content: "Deploy on Vercel" },
              { id: "deploy-on-netlify", content: "Deploy on Netlify" },
            ],
            contents: [
              { heading: "deploy-on-vercel", content: "Hello from **Vercel**." },
              { heading: "deploy-on-netlify", content: "Hello from **Netlify**." },
            ],
          },
          markdown:
            "## Deploy on Vercel [#deploy-on-vercel]\n\nHello from **Vercel**.\n\n## Deploy on Netlify [#deploy-on-netlify]\n\nHello from **Netlify**.\n",
        },
      ],
    });
  });

  test("a condition and a nested include read the props of the file around them", async () => {
    const page: PageCase = {
      source: '<include framework="astro">./_outer.md</include>\n',
      files: {
        "_outer.md":
          '<script setup>\ndefineProps(["framework"]);\n</script>\n\n<template v-if="framework === \'astro\'">\n\nOn Astro.\n\n</template>\n\n<include :name="framework.toUpperCase()">./_inner.md</include>\n',
        "_inner.md": '<script setup>\ndefineProps(["name"]);\n</script>\n\nInner {{ name }}.\n',
      },
    };
    expect(await buildPage(page)).toEqual({
      pages: [
        {
          html: "<p>On Astro.</p><p>Inner ASTRO.</p>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "On Astro." }, { content: "Inner ASTRO." }],
          },
          markdown: "On Astro.\n\nInner ASTRO.\n",
        },
      ],
    });
  });

  test("an included file reads only what its include gives, not the names of the page, in its HTML and its Markdown", async () => {
    const page: PageCase = {
      source:
        '<include>./_name.md</include>\n\n<script>\nexport const version = "1";\n</script>\n\nPage {{ version }}.\n',
      files: { "_name.md": "Included {{ version }}.\n" },
    };
    const built = await buildPage(page);
    if (!("pages" in built)) throw new Error(JSON.stringify(built));
    expect(built.pages[0]!.html).toBe("<p>Included .</p><p>Page 1.</p>");
    expect(built.pages[0]!.markdown).toBe("Included .\n\nPage 1.\n");
  });

  test("a prop the file doesn't declare, a directive on the include, a prop of a code file, and a footnote that reads a prop", async () => {
    const files = {
      "_greeting.md": greeting,
      "_hello.md":
        '<script setup>\ndefineProps(["framework"]);\n</script>\n\nHi {{ framework }}.\n',
      "_plain.md": "Plain.\n",
      "a.ts": "a;\n",
    };
    expect(
      await buildPage({
        source: '<include framework="a" frameworks="b">./_hello.md</include>\n',
        files,
      }),
    ).toEqual({
      error:
        '[Vuesho] /_hello.md: page.md includes this file with the props `frameworks`, which its `defineProps()` doesn\'t declare: declare them, like `defineProps<{ frameworks: string }>()` in its `<script setup lang="ts">`, or remove them from the include. (E-INCLUDE)',
    });
    expect(
      await buildPage({ source: '<include v-if="true">./_greeting.md</include>\n', files }),
    ).toEqual({ problems: ["E-INCLUDE@1:1"] });
    expect(await buildPage({ source: '<include a="b">./a.ts</include>\n', files })).toEqual({
      problems: ["E-INCLUDE@1:1"],
    });
    // A footnote is written at the end of the page, outside the include whose props it would read.
    expect(
      await buildPage({
        source: '<include word="a">./_note.md</include>\n',
        files: {
          "_note.md":
            '<script setup>\ndefineProps(["word"]);\n</script>\n\nText[^1].\n\n[^1]: Note {{ word }}.\n',
        },
      }),
    ).toEqual({ problems: ["E-INCLUDE@7:12"] });
  });

  test("a line range of a code file, of its region, and of a Markdown file, which takes the blocks that start in it", async () => {
    const page: PageCase = {
      source:
        "<include>./a.ts{2,3}</include>\n\n<include>./a.ts#one{2,}</include>\n\n<include>./_p.md{3,5}</include>\n",
      files: {
        "a.ts": "// #region one\nconst a = 1;\nconst b = 2;\n// #endregion one\n",
        "_p.md": "First.\n\nSecond.\n\nThird.\n\nFourth.\n",
      },
    };
    const expected = {
      pages: [
        {
          html: "<pre>const a = 1;\nconst b = 2;</pre><pre>const b = 2;</pre><p>Second.</p><p>Third.</p>",
          toc: [],
          structuredData: {
            headings: [],
            contents: [{ content: "Second." }, { content: "Third." }],
          },
          markdown:
            "```ts\nconst a = 1;\nconst b = 2;\n```\n\n```ts\nconst b = 2;\n```\n\nSecond.\n\nThird.\n",
        },
      ],
    };
    expect(await buildPage(page)).toEqual(expected);
    expect(await buildPage({ ...page, source: "<include>./a.ts{5,}</include>\n" })).toEqual({
      problems: ["E-INCLUDE@1:1"],
    });
  });

  test("each include is a component of its own: the state of its script, its imports from its folder, and names the page declares too", async () => {
    const part =
      '<script setup>\nimport { ref } from "vue";\nimport { label } from "./label";\nconst count = ref(2);\n</script>\n\n{{ label }} {{ count }}\n';
    const page: PageCase = {
      source:
        '<include>./sub/_part.md</include>\n\n<include>./sub/_part.md</include>\n\n<script setup>\nimport { ref } from "vue";\nconst count = ref(1);\n</script>\n\n{{ count }}\n',
      files: { "sub/_part.md": part, "sub/label.ts": 'export const label = "Count";\n' },
    };
    expect(await buildPage(page)).toMatchObject({
      pages: [{ html: "<p>Count 2</p><p>Count 2</p><p>1</p>" }],
    });
  });
});

describe("a loop in the outputs", () => {
  test("a record that a loop repeats has each item, under the conditions of the branches around the loop", async () => {
    const page: PageCase = {
      source:
        '<template v-if="framework === \'astro\'">\n\n<template v-for="i in [1, 2]">\n\nRow {{ i }}.\n\n</template>\n\n</template>\n\nEnd.\n',
      params: ["framework"],
      props: [{ framework: "astro" }, { framework: "waku" }],
    };
    const result = await buildPage(page);
    if (!("pages" in result)) throw new Error(JSON.stringify(result));
    const contents = result.pages.map(
      ({ structuredData }) => (structuredData as { contents: { content: string }[] }).contents,
    );
    expect(contents[0]!.map(({ content }) => content)).toEqual(["Row 1.", "Row 2.", "End."]);
    expect(contents[1]!.map(({ content }) => content)).toEqual(["End."]);
  });

  test("a record of elements that a loop repeats has each item, as the Markdown has", async () => {
    const page: PageCase = {
      source:
        "<ul>\n<li v-for=\"c in ['x', 'y']\">{{ c }}</li>\n</ul>\n\n<template v-for=\"(c, i) in ['x', 'y']\">\n\n<Card :title=\"c\">Card {{ i }} of {{ c }}</Card>\n\n</template>\n",
    };
    const result = await buildPage(page);
    if (!("pages" in result)) throw new Error(JSON.stringify(result));
    const { contents } = result.pages[0]!.structuredData as { contents: { content: string }[] };
    expect(contents.map(({ content }) => content)).toEqual([
      "x",
      "y",
      '<Card title="x">Card 0 of x</Card>',
      '<Card title="y">Card 1 of y</Card>',
    ]);
  });

  test("a record in a loop is under the branches around it in the loop, which read its alias", async () => {
    const page: PageCase = {
      source:
        '<template v-for="i in [1, 2]">\n<div v-if="i === 1">\n\nOne {{ i }}\n\n</div>\n<div v-else>\n\nOther {{ i }}\n\n</div>\n</template>\n',
    };
    const result = await buildPage(page);
    if (!("pages" in result)) throw new Error(JSON.stringify(result));
    const { contents } = result.pages[0]!.structuredData as { contents: { content: string }[] };
    expect(contents.map(({ content }) => content)).toEqual(["One 1", "Other 2"]);
  });
});

describe("the Markdown of a page has the values of its blocks, in containers and on lines with tabs", () => {
  const markdownOf = async (source: string, framework: string, files?: Record<string, string>) => {
    const result = await buildPage({
      source,
      params: ["framework"],
      props: [{ framework }],
      ...(files && { files }),
    });
    if (!("pages" in result)) throw new Error(JSON.stringify(result));
    return result.pages[0]!.markdown;
  };

  test.each([
    ["Para line one\n\t\tand {{ framework }} two.\n", "Para line one\nand waku two.\n"],
    ["- item\n\n  Para one\n\tx {{ framework }} y\n", "- item\n\n  Para one\n  x waku y\n"],
    ["-\tA {{ framework }} b\n", "- A waku b\n"],
    ["- item\n\tcont {{ framework }} x\n", "- item\n  cont waku x\n"],
    ["- a\n  - b\n\t  c {{ framework }} d\n", "- a\n  - b\n    c waku d\n"],
    [">\tA {{ framework }}\n>\tB\n", "> A waku\n> B\n"],
    [
      "<Callout>\n\tBody {{ framework }} x\n\t  more {{ framework }} y\n</Callout>\n",
      "<Callout>\nBody waku x\nmore waku y\n</Callout>\n",
    ],
    [
      "- item\n\n  Para\n\tx <Badge v-if=\"framework === 'astro'\">B</Badge> y\n",
      "- item\n\n  Para\n  x  y\n",
    ],
    [
      "| a |\n| - |\n| `x` \\| {{ framework }} y |\n",
      "| a             |\n| ------------- |\n| `x` \\| waku y |\n",
    ],
    // A form on a later line of a list item has the item's indent on each of its lines, as a quote has its `>`.
    [
      '- item\n  <Note title="Yes">\n  Shown\n  </Note>\n- next\n',
      "- item\n  > **Yes**\n  >\n  > Shown\n- next\n",
    ],
    [
      '> - item\n>   <Note title="Yes">\n>   Shown\n>   </Note>\n',
      "> - item\n>   > **Yes**\n>   >\n>   > Shown\n",
    ],
  ])("%j", async (source, expected) => {
    expect(await markdownOf(source, "waku")).toBe(expected);
  });

  test("an image after a tab keeps its parentheses", async () => {
    const markdown = await markdownOf("- item\n\n  Para\n\tx ![a](/a.png) y\n", "waku");
    expect(markdown).toBe("- item\n\n  Para\n  x ![a](/a.png) y\n");
  });
});

test("a step in an arm of a chain belongs to the list around it, whatever the other arms hold", async () => {
  const source = [
    "## One [step]",
    "",
    "Text.",
    "",
    "<template v-if=\"framework === 'astro'\">",
    "",
    "## Astro [step]",
    "",
    "</template>",
    "<template v-else>",
    "",
    "## Other",
    "",
    "</template>",
    "",
    "## Two [step]",
  ].join("\n");
  const result = await buildPage({
    source,
    params: ["framework"],
    props: [{ framework: "astro" }, { framework: "waku" }],
    options: fumadocs,
  });
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  const [astro, waku] = result.pages;
  expect(astro!.html!.match(/data-c="Steps"/g)).toHaveLength(1);
  expect((astro!.toc as { _step?: number }[]).map((item) => item._step)).toEqual([1, 2, 3]);
  expect((waku!.toc as { _step?: number }[]).map((item) => item._step)).toEqual([1, undefined, 2]);
});

test("the search text of a heading is what renders, while its id is from its source", async () => {
  const result = await buildPage({
    source: "## Hi <Badge v-if=\"framework === 'astro'\">x</Badge>\n",
    params: ["framework"],
    props: [{ framework: "astro" }, { framework: "waku" }],
  });
  if (!("pages" in result)) throw new Error(JSON.stringify(result));
  const [astro, waku] = result.pages.map((page) => page.structuredData);
  expect(astro).toEqual({ headings: [{ id: "hi-x", content: "Hi x" }], contents: [] });
  expect(waku).toEqual({ headings: [{ id: "hi-x", content: "Hi" }], contents: [] });
});

describe("the outputs have the values of what renders, wherever the page writes it", () => {
  const fw = { params: ["framework"], props: [{ framework: "astro" }, { framework: "waku" }] };
  /** The outputs of a page. */
  const outputs = async (page: PageCase) => {
    const built = await buildPage(page);
    if (!("pages" in built)) throw new Error(JSON.stringify(built));
    return built.pages;
  };
  const markdown = async (page: PageCase) => (await outputs(page)).map((each) => each.markdown);

  test("a value of a setext heading is evaluated, in a list item too", async () => {
    expect(await markdown({ source: "Title {{ 1 + 1 }}\n=====\n\nBody.\n" })).toEqual([
      "# Title 2 [#title-2]\n\nBody.\n",
    ]);
    expect(await markdown({ source: "- Item {{ 1 + 1 }}\n  ===\n" })).toEqual([
      "- # Item 2 [#item-2]\n",
    ]);
  });

  test("a heading is one line, with its id after its title, and an ATX heading drops its closing `#`s", async () => {
    expect(await markdown({ source: "Title {{ 1 + 1 }}\n2 more\n---\n\nBody.\n" })).toEqual([
      "## Title 2 2 more [#title-22-more]\n\nBody.\n",
    ]);
    expect(await markdown({ ...fw, source: "## Hi {{ framework }} ##\n\nText.\n" })).toEqual([
      "## Hi astro [#hi-astro]\n\nText.\n",
      "## Hi waku [#hi-waku]\n\nText.\n",
    ]);
  });

  test("a cell of a table in a quote has its values, and a lazy line of a list item gets its indent", async () => {
    expect(await markdown({ source: "> | a | b |\n> | - | - |\n> | {{ 1 + 1 }} | x |\n" })).toEqual(
      ["> | a   | b   |\n> | --- | --- |\n> | 2   | x   |\n"],
    );
    // Not a table: a paragraph, then a list item whose paragraph goes on lazily.
    expect(await markdown({ source: "a | b\n- | -\nx | {{ 1 + 1 }}\n" })).toEqual([
      "a | b\n\n- | -\n  x | 2\n",
    ]);
  });

  test("a chain runs across a line of only elements and the blocks after it", async () => {
    const pages = await outputs({
      ...fw,
      source:
        "<Callout v-if=\"framework === 'astro'\">A</Callout>\n<template v-else>\n\n## Else\n\n</template>\n",
    });
    expect(pages).toEqual([
      {
        html: '<aside data-c="Callout">A</aside>',
        toc: [],
        structuredData: { headings: [], contents: [{ content: "<Callout>A</Callout>" }] },
        markdown: "<Callout>A</Callout>\n",
      },
      {
        html: '<h2 id="else">Else</h2>',
        toc: [{ title: "Else", depth: 2, url: "#else" }],
        structuredData: { headings: [{ id: "else", content: "Else" }], contents: [] },
        markdown: "## Else [#else]\n",
      },
    ]);
  });

  test("an element whose `v-for` or `v-if` the server applies is written without it", async () => {
    expect(
      await markdown({ source: "<ul>\n<li v-for=\"c in ['x', 'y']\">{{ c }}</li>\n</ul>\n" }),
    ).toEqual(["<ul>\n<li>x</li>\n\n<li>y</li>\n</ul>\n"]);
    expect(
      await markdown({
        ...fw,
        source: "<div v-if=\"framework === 'astro'\">\n\nAstro.\n\n</div>\n\nEnd.\n",
      }),
    ).toEqual(["<div>\nAstro.\n</div>\n\nEnd.\n", "End.\n"]);
  });

  test("a chain of an included section is applied, and the id of a heading follows an element that ends it", async () => {
    // The page gives its param to the include, which a page of the build does.
    const part =
      '<script setup>\ndefineProps(["framework"]);\n</script>\n\n## Install\n\n<template v-if="framework === \'astro\'">\n\n### Astro\n\n</template>\n<template v-else>\n\n### Other\n\n</template>\n\n## Next\n';
    const built = await buildPage({
      ...fw,
      source: '<include :framework="framework">./part.md#install</include>\n',
      files: { "part.md": part },
    });
    if (!("pages" in built)) throw new Error(JSON.stringify(built));
    expect(built.pages.map(({ markdown }) => markdown)).toEqual([
      "## Install [#install]\n\n### Astro [#astro]\n",
      "## Install [#install]\n\n### Other [#other]\n",
    ]);
    expect(
      await markdown({
        ...fw,
        source: "## Title <Badge v-if=\"framework === 'astro'\">new</Badge>\n",
      }),
    ).toEqual(["## Title <Badge>new</Badge> [#title-new]\n", "## Title [#title-new]\n"]);
  });

  test("an include over several lines is replaced up to its closing tag", async () => {
    expect(
      await markdown({
        source: "<include>\n./part.md\n</include>\n\nEnd.\n",
        files: { "part.md": "Part {{ 1 + 1 }}.\n" },
      }),
    ).toEqual(["Part 2.\n\nEnd.\n"]);
  });

  test("a link to a reference definition is an inline link", async () => {
    expect(
      await markdown({ source: "See [a][ref] and {{ 1 + 1 }}.\n\n[ref]: https://x.dev\n" }),
    ).toEqual(["See [a](https://x.dev) and 2.\n"]);
  });

  test("a note referenced only in a branch that doesn't render stays, as Fumadocs' footnotes do", async () => {
    const pages = await outputs({
      ...fw,
      source:
        "<template v-if=\"framework === 'astro'\">\n\nA[^1].\n\n</template>\n\nB[^2].\n\n[^1]: One.\n[^2]: Two.\n",
    });
    expect(pages[1]!.markdown).toBe("B[^2].\n\n[^1]: One.\n\n[^2]: Two.\n");
    expect(pages[1]!.html).toContain("One.");
  });

  test("a slot's `<template>` in a paragraph is a problem at its tag", async () => {
    const page: PageCase = { source: "<Pair>\n<template #left>L</template> Right.\n</Pair>\n" };
    const expected = { problems: ["E-SLOT-PARAGRAPH@2:1"] };
    expect(await buildPage(page)).toEqual(expected);
  });

  test("a block inside a quote or a list item has the prefix of the container on each of its lines", async () => {
    const markdownOf = async (source: string) => {
      const result = await buildPage({
        source,
        files: { "p.md": "Part {{ 1 + 1 }}\nmore\n\nTwo\n" },
      });
      if (!("pages" in result)) throw new Error(JSON.stringify(result));
      return result.pages[0]!.markdown;
    };
    expect(await markdownOf('> <Note title="Hi">\n> Body {{ 1 + 1 }}.\n> </Note>\n\nEnd.\n')).toBe(
      "> > **Hi**\n> >\n> > Body 2.\n\nEnd.\n",
    );
    expect(
      await markdownOf(
        '- <template v-if="true">\n\n  A {{ 1 + 1 }}\n  B\n\n  </template>\n- next\n',
      ),
    ).toBe("- A 2\n  B\n\n- next\n");
    expect(await markdownOf("> <include>./p.md</include>\n")).toBe("> Part 2\n> more\n>\n> Two\n");
  });

  test("a block with a value is written from its content as the plugins of markdown-it leave it, as its HTML renders it", async () => {
    // An alert's first paragraph leaves out its `[!NOTE]` line, as `markdown-it-github-alerts` does, so its HTML and
    // its Markdown don't have it.
    const alerts = (md: MarkdownIt) =>
      md.core.ruler.after("block", "alerts", (state) => {
        for (const token of state.tokens) {
          if (token.type === "inline" && token.content.startsWith("[!NOTE]\n")) {
            token.content = token.content.slice("[!NOTE]\n".length);
          }
        }
      });
    expect(
      await markdown({
        source: "> [!NOTE]\n> Use {{ 1 + 1 }}.\n> And {{ 2 + 2 }}.\n\n> [!NOTE]\n> Plain.\n",
        options: { markdownItPlugins: [alerts] },
      }),
    ).toEqual(["> Use 2.\n> And 4.\n\n> Plain.\n"]);
    // A line ending with `!!` is a paragraph whose content leaves the marker out.
    const shout = (md: MarkdownIt) =>
      md.block.ruler.before("paragraph", "shout", (state, start, _end, silent) => {
        const line = state.src.slice(
          state.bMarks[start]! + state.tShift[start]!,
          state.eMarks[start],
        );
        if (!line.endsWith(" !!")) return false;
        if (silent) return true;
        state.push("paragraph_open", "p", 1).map = [start, start + 1];
        const inline = state.push("inline", "", 0);
        Object.assign(inline, {
          content: line.slice(0, -3),
          map: [start, start + 1],
          children: [],
        });
        state.push("paragraph_close", "p", -1);
        state.line = start + 1;
        return true;
      });
    expect(
      await markdown({ source: "Hi {{ 1 + 1 }} !!\n", options: { markdownItPlugins: [shout] } }),
    ).toEqual(["Hi 2\n"]);
    const greet = (md: MarkdownIt) =>
      md.core.ruler.after("block", "greet", (state) => {
        for (const token of state.tokens) {
          if (token.type === "inline") token.content = token.content.replace("Hi", "Hello");
        }
      });
    const pages = await outputs({
      source: "Hi {{ 1 + 1 }}.\n",
      options: { markdownItPlugins: [greet] },
    });
    expect(pages[0]!.markdown).toBe("Hello 2.\n");
    expect(pages[0]!.structuredData).toEqual({ headings: [], contents: [{ content: "Hello 2." }] });
  });
});

test("a rule gives the fields of the page data that the plugins name, as JSON", async () => {
  // The words of the page's text, and a date, which the page data has as JSON writes it.
  const words = (md: MarkdownIt) =>
    md.core.ruler.push("words", (state) => {
      const env = state.env as MarkdownEnv;
      env.pageData.words = state.tokens
        .filter((token) => token.type === "inline")
        .reduce((count, token) => count + token.content.split(/\s+/).length, 0);
      env.pageData.checked = new Date(Date.UTC(2026, 0, 31));
    });
  const page: PageCase = {
    source: "Hello world.\n\nTwo more words.\n",
    options: { markdownItPlugins: [words] },
    pageData: ["words", "checked"],
  };
  const expected = {
    pages: [
      {
        html: "<p>Hello world.</p><p>Two more words.</p>",
        toc: [],
        structuredData: {
          headings: [],
          contents: [{ content: "Hello world." }, { content: "Two more words." }],
        },
        markdown: "Hello world.\n\nTwo more words.\n",
        pageData: { words: 5, checked: "2026-01-31T00:00:00.000Z" },
      },
    ],
  };
  expect(await buildPage(page)).toEqual(expected);
});

test("a field of the page data that no plugin names, or that JSON can't hold, fails the page, naming it", async () => {
  const fields = (md: MarkdownIt) =>
    md.core.ruler.push("fields", (state) => {
      Object.assign((state.env as MarkdownEnv).pageData, {
        tags: new Set(["vue"]),
        meta: { ratio: Number.NaN, list: [1, () => 2] },
        size: 2n,
        unnamed: "text",
        empty: undefined,
      });
    });
  const page: PageCase = {
    source: "Text.\n",
    options: { markdownItPlugins: [fields] },
    pageData: ["tags", "meta", "size", "empty"],
  };
  const problems = { problems: Array(4).fill("E-PAGE-DATA@1:1") };
  expect(await buildPage(page)).toEqual(problems);
  const error = (await compilePage(page).catch((caught: unknown) => caught)) as MarkdownError;
  expect(error.diagnostics.map((item) => item.message)).toEqual([
    "`tags`, which a rule gives the page data in `env.pageData`, is an instance of Set, which JSON can't hold: give it a JSON value.",
    "`meta.ratio`, which a rule gives the page data in `env.pageData`, is NaN, which JSON can't hold: give it a JSON value.",
    "`size`, which a rule gives the page data in `env.pageData`, is the BigInt 2, which JSON can't hold: give it a JSON value.",
    "`unnamed`, which a rule gives the page data in `env.pageData`, is a field that no plugin names in `pageData`: name it in the plugin that adds the rule.",
  ]);
});

test("a task item has a checkbox, and its search record is its text", async () => {
  const page: PageCase = { source: "## A\n\n- [x] done\n- [ ] todo\n" };
  const expected = {
    pages: [
      {
        html: '<h2 id="a">A</h2><ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" disabled checked> done</li><li class="task-list-item"><input type="checkbox" disabled> todo</li></ul>',
        toc: [{ title: "A", depth: 2, url: "#a" }],
        structuredData: {
          headings: [{ id: "a", content: "A" }],
          contents: [
            { heading: "a", content: "done" },
            { heading: "a", content: "todo" },
          ],
        },
        markdown: "## A [#a]\n\n- [x] done\n- [ ] todo\n",
      },
    ],
  };
  expect(await buildPage(page)).toEqual(expected);
});
