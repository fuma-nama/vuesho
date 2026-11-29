// Copied from `packages/graphql/src/utils/to-static-data.ts` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import Slugger from "github-slugger";
import {
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  type GraphQLSchema,
} from "graphql";
import type { StructuredData, TOCEntry } from "vuesho/config";
import { idToTitle } from "@vuesho/api-docs";
import type { GraphQLPageProps } from "./builder";

export function toStaticData(
  page: Omit<GraphQLPageProps, "schema">,
  schema: GraphQLSchema,
): {
  toc: TOCEntry[];
  structuredData: StructuredData;
} {
  const slugger = new Slugger();
  const toc: TOCEntry[] = [];
  const structuredData: StructuredData = { headings: [], contents: [] };

  function onHeading(title: string) {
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

  function onContent(content: string | null | undefined | false) {
    if (!content) return;

    structuredData.contents.push({
      content,
      heading: structuredData.headings.at(-1)?.id,
    });
  }

  for (const item of page.items ?? []) {
    if (item.type === "operation") {
      const field = schema.getRootType(item.kind)?.getFields()[item.name];
      if (!field) continue;

      if (page.showTitle) onHeading(idToTitle(field.name));
      onContent(field.description);
      for (const arg of field.args) {
        onContent(arg.description && `${arg.name}: ${arg.description}`);
      }
      continue;
    }

    const type = schema.getType(item.name);
    if (!type) continue;

    if (page.showTitle) onHeading(type.name);
    onContent(type.description);

    if (isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)) {
      for (const field of Object.values(type.getFields())) {
        onContent(field.description && `${field.name}: ${field.description}`);
      }
    } else if (isEnumType(type)) {
      for (const value of type.getValues()) {
        onContent(value.description && `${value.name}: ${value.description}`);
      }
    }
  }

  return { toc, structuredData };
}
