// Copied from `packages/asyncapi/src/utils/pages/to-static-data.ts` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import Slugger, { slug } from "github-slugger";
import type { StructuredData, TOCEntry } from "vuesho/config";
import { dereferenceBundledDocument } from "@vuesho/api-docs/json-schema";
import { resolveOperation } from "../document/schema";
import type { AsyncAPIObject } from "../types";
import type { AsyncAPIPageProps } from "./builder";

/** The table of contents of a page and its headings and text for search. */
export function toStaticData(
  page: AsyncAPIPageProps,
  document: AsyncAPIObject,
): {
  toc: TOCEntry[];
  structuredData: StructuredData;
} {
  const doc = dereferenceBundledDocument(document).dereferenced;
  const slugger = new Slugger();
  const toc: TOCEntry[] = [];
  const structuredData: StructuredData = { headings: [], contents: [] };

  function content(text: string | undefined, heading: string | undefined) {
    if (text) structuredData.contents.push({ content: text, heading });
  }

  for (const item of page.operations ?? []) {
    const info = resolveOperation(doc, item.id);
    if (!info) continue;
    // The anchors of an operation are under its heading when the page shows titles.
    let prefix = "";
    let heading: string | undefined;

    if (page.showTitle) {
      heading = slugger.slug(info.title);
      prefix = `${heading}.`;

      toc.push({ depth: 2, title: info.title, url: `#${heading}` });
      structuredData.headings.push({ content: info.title, id: heading });
    }

    content(info.description, heading);
    if (info.channel.description !== info.description) content(info.channel.description, heading);

    for (const { id, name, message } of info.messages) {
      const anchor = `${prefix}messages.${slug(id)}`;

      structuredData.headings.push({ content: name, id: anchor });
      content(message.summary, anchor);
      content(message.description, anchor);
    }
  }

  return { toc, structuredData };
}
