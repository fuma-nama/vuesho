import { decodeHTMLAttribute } from "entities/decode";

const TAG =
  /<!--[\s\S]*?(?:-->|$)|<[!?/][^>]*>?|<([a-z][^\t\n\f\r />]*)((?:[^>"']|"[^"]*"|'[^']*')*)>?/gi;
const ATTRIBUTE =
  /([^\t\n\f\r />][^\t\n\f\r />=]*)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"?|'([^']*)'?|([^\t\n\f\r >]*)))?/dg;
const TEXT = /^(?:script|style|xmp|iframe|noembed|noframes|textarea|title)$/i;

const bytesAsText = new TextDecoder("latin1");
const utf8 = new TextDecoder();

export function extractLinks(bytes: Uint8Array, anchors?: Set<string>): string[] {
  const html = bytesAsText.decode(bytes);
  const links: string[] = [];

  TAG.lastIndex = 0;

  for (let tag = TAG.exec(html); tag; tag = TAG.exec(html)) {
    const [, name, attributes = ""] = tag;
    if (!name) continue;
    const link = /^(?:a|area)$/i.test(name);
    if (link || (anchors && /\b(?:id|name)\b/i.test(attributes))) {
      const from = tag.index + 1 + name.length;
      const seen = new Set<string>();

      for (const attribute of attributes.matchAll(ATTRIBUTE)) {
        const key = attribute[1]!.toLowerCase();
        if ((key !== "href" && key !== "id" && key !== "name") || seen.has(key)) continue;
        seen.add(key);

        const span = attribute.indices!.slice(2).find(Boolean);
        const value = span
          ? decodeHTMLAttribute(utf8.decode(bytes.subarray(from + span[0], from + span[1])))
          : "";

        if (key === "href") {
          if (link) links.push(value);
        } else if (value && anchors && (key === "id" || /^a$/i.test(name))) anchors.add(value);
      }
    }

    if (TEXT.test(name)) {
      const end = new RegExp(`</${name}[\\t\\n\\f\\r />]`, "gi");
      end.lastIndex = TAG.lastIndex;
      TAG.lastIndex = end.exec(html)?.index ?? html.length;
    }
  }

  return links;
}
