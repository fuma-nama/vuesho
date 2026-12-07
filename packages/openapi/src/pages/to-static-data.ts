// Copied from `packages/openapi/src/utils/pages/to-static-data.ts` of Fumadocs.

import type { Document, OperationObject, PathItemObject } from "../types";
import Slugger from "github-slugger";
import type { StructuredData, TOCEntry } from "vuesho/config";
import type { OpenAPIPageProps } from "./builder";
import { dereference, dereferenceBundledDocument } from "@vuesho/api-docs/json-schema";
import { getOperationTitle } from "../document/schema";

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

  function addOperation(item: OperationObject, pathItem: PathItemObject, path: string) {
    if (page.showTitle) {
      const title = getOperationTitle(item, pathItem, path);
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

    if (item.description) {
      structuredData.contents.push({
        content: item.description,
        heading: structuredData.headings.at(-1)?.id,
      });
    }
  }

  for (const item of page.operations ?? []) {
    const pathItem = dereference(proxied.paths?.[item.path]);
    const operation = pathItem?.[item.method];
    if (!pathItem || !operation) continue;

    addOperation(operation, pathItem, item.path);
  }

  for (const item of page.webhooks ?? []) {
    const pathItem = dereference(proxied.webhooks?.[item.name]);
    const operation = pathItem?.[item.method];
    if (!pathItem || !operation) continue;

    addOperation(operation, pathItem, `/${item.name}`);
  }

  return { toc, structuredData };
}
