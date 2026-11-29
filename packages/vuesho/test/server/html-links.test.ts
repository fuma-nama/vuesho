import { expect, test } from "vitest";
import { extractLinks } from "../../src/server/html-links";

const bytes = (html: string) => new TextEncoder().encode(html);

const read = (html: string) => {
  const anchors = new Set<string>();
  return { links: extractLinks(bytes(html), anchors), anchors: [...anchors] };
};

test("the attributes of a tag, split by any space of HTML, with the first of a repeated one, as the tokenizer reads them", () => {
  expect(
    read(
      `<DIV id="a"\tclass='b'\nhidden\fdata-x=1\r=odd title="&lt;x&gt;" id="second"><A HREF=/é/ Name="à&amp;b" href="/second">`,
    ),
  ).toEqual({ links: ["/é/"], anchors: ["a", "à&b"] });
});

test("the scan goes on past the other attributes, whose quoted values can hold `>`", () => {
  const html = `<span style="a > b" id="one"><a title='x>y' href="/next" name=top>Next</a><p data-x=">">`;
  expect(read(html)).toEqual({ links: ["/next"], anchors: ["one", "top"] });
  expect(extractLinks(bytes(html))).toEqual(["/next"]);
});

test("comments, CDATA and the content of text elements have no tags", () => {
  const html = `<!-- <a href="/a"> --><![CDATA[<a href="/b">]]><script>"<a href='/c'>"</SCRIPT ><a href="/d" id="d">`;
  expect(read(html)).toEqual({ links: ["/d"], anchors: ["d"] });
});

test("an `<area>` is a link, and its `name` names no anchor, as only the `name` of an `<a>` does", () => {
  expect(read(`<map><area href="/map" name="area"></map><a name="top">`)).toEqual({
    links: ["/map"],
    anchors: ["top"],
  });
});
