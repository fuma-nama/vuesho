// Copied from `packages/asyncapi/src/utils/pages/to-static-data.ts` of Fumadocs.

import Slugger, { slug } from "github-slugger";
import type { StructuredData, TOCEntry } from "vuesho/config";
import { dereferenceBundledDocument } from "@vuesho/api-docs/json-schema";
import { resolveOperation, type OperationMessage } from "../document/schema";
import type { AsyncAPIObject } from "../types";
import type { AsyncAPIPageProps } from "./builder";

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

  function addMessages(messages: OperationMessage[], section: string) {
    for (const { id, name, message } of messages) {
      const anchor = `${section}.${slug(id)}`;

      structuredData.headings.push({ content: name, id: anchor });
      content(message.summary, anchor);
      content(message.description, anchor);
    }
  }

  for (const item of page.operations ?? []) {
    const info = resolveOperation(doc, item.id);
    if (!info) continue;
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

    addMessages(info.messages, `${prefix}messages`);
    if (info.reply) addMessages(info.reply.messages, `${prefix}reply`);
  }

  return { toc, structuredData };
}
