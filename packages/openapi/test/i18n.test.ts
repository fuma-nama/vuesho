import { expect, test } from "vitest";
import apiDocsPacks from "../../api-docs/src/.translations/packs.json";
import { openapiPlugin } from "../src";
import { translationKeys } from "../src/.translations";

test("every key the plugin lists has a text in each language pack, with those of the API docs", () => {
  const packs = openapiPlugin().translations!;
  // The packs of the API docs have every key of theirs, as their own test checks.
  const keys = [...Object.keys(apiDocsPacks.ja), ...translationKeys];
  expect(Object.keys(packs)).toEqual(["ja", "zh-CN", "zh-TW"]);
  for (const [tag, value] of Object.entries(packs) as [string, Record<string, string>][]) {
    // A key the UI gains has no text until `scripts/gen-language.ts` runs again.
    expect(
      keys.filter((key) => !value[key]),
      tag,
    ).toEqual([]);
    expect(Object.keys(value).sort(), tag).toEqual([...new Set(keys)].sort());
    expect(value).toMatchObject((apiDocsPacks as Record<string, object>)[tag]!);
  }
});
