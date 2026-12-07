import { h } from "vue";
import { MdRoot } from "../src/app/outputs";
import type { DefaultPageData } from "../src/content/schema";
import { createCollection, type Collection, type CollectionFiles } from "../src/content/define";
import type { MetaData } from "../src/site/types";

type Files = Required<CollectionFiles>;

export function filesOf(
  files: Record<string, unknown>,
  lastModified?: Record<string, string>,
): Files {
  const pages: Files["pages"] = { data: {}, load: {}, lastModified };
  const meta: Files["meta"] = {};
  for (const [path, data] of Object.entries(files)) {
    const key = `./${path}`;
    if (path.endsWith(".json")) {
      meta[key] = data;
      continue;
    }
    pages.data[key] = data;
    pages.load[key] = async () => ({
      default: () => null,
      outputs: () =>
        h(MdRoot, null, () => [
          h("h2", { "data-id": "intro" }, "Intro"),
          h("p", `Text of ${path}`),
        ]),
      toc: [{ title: "Intro", url: "#intro", depth: 2 }],
    });
  }
  return { dir: "content", absoluteDir: "/site/content", query: "collection=docs", pages, meta };
}

export const collectionFrom = (files: CollectionFiles) =>
  createCollection(() => files) as Collection<{ pageData: DefaultPageData; metaData: MetaData }>;

export function collectionOf(files: Record<string, unknown>) {
  return collectionFrom(filesOf(files));
}
