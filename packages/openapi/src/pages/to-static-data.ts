// Copied from `packages/openapi/src/utils/pages/to-static-data.ts` of Fumadocs at `fumadocs-openapi@12.6.7`.

import type { Document, OperationObject } from "../types";
import Slugger from "github-slugger";
import type { StructuredData, TOCEntry } from "vuesho/config";
import type { OpenAPIPageProps } from "./builder";
import { idToTitle } from "@vuesho/api-docs";
import { dereference, dereferenceBundledDocument } from "@vuesho/api-docs/json-schema";

export function toStaticData(
  page: OpenAPIPageProps,
  doc: Document,
): {
  toc: TOCEntry[];
  structuredData: StructuredData;
} {
  const proxied = dereferenceBundledDocument(doc).dereferenced;
  const slugger = new Slugger();
  const toc: TOCEntry[] = [];
  const structuredData: StructuredData = { headings: [], contents: [] };

  function pathItem(item: OperationObject, defaultTitle: string) {
    if (page.showTitle && item.operationId) {
      const title = item.summary || (item.operationId ? idToTitle(item.operationId) : defaultTitle);
      const id = slugger.slug(title);

      toc.push({
        depth: 2,
        title,
        url: `#${id}`,
      });
      structuredData.headings.push({
        content: title,
        id,
      });
    }

    if (item.description)
      structuredData.contents.push({
        content: item.description,
        heading: structuredData.headings.at(-1)?.id,
      });
  }

  for (const item of page.operations ?? []) {
    const operation = dereference(proxied.paths?.[item.path])?.[item.method];
    if (!operation) continue;

    pathItem(operation, item.path);
  }

  for (const item of page.webhooks ?? []) {
    const webhook = dereference(proxied.webhooks?.[item.name])?.[item.method];
    if (!webhook) continue;

    pathItem(webhook, item.name);
  }

  return { toc, structuredData };
}
