import { expect, test } from "vitest";
import {
  packs as apiDocsPacks,
  translationKeys as apiDocsKeys,
} from "../../api-docs/src/.translations";
import { openapiPlugin } from "../src";
import { translationKeys } from "../src/.translations";

test("every key the plugin lists has a text in each language pack, with those of the API docs", async () => {
  const packs = openapiPlugin().translations!;
  const keys = [...new Set([...apiDocsKeys, ...translationKeys])].sort();
  expect(Object.keys(packs)).toEqual(Object.keys(apiDocsPacks));
  for (const [tag, pack] of Object.entries(packs)) {
    const value = typeof pack === "function" ? await pack() : pack;
    expect(Object.keys(value).sort(), tag).toEqual(keys);
    expect(value).toMatchObject(await apiDocsPacks[tag]!());
  }
});
