// The browser half of the engine, as the docs write it: the search of an index, on the server and in the browser.
import type { SearchFunction } from "vuesho/search";

export type AcmeIndex = { url: string; title: string; text: string }[];

export default function searchIndex(index: AcmeIndex): SearchFunction {
  return (query) => {
    const words = query.toLowerCase();
    return index
      .filter((page) => `${page.title} ${page.text}`.toLowerCase().includes(words))
      .map((page) => ({ id: page.url, url: page.url, type: "page" as const, content: page.title }));
  };
}
