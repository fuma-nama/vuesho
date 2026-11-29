import { expect, test } from "vitest";
import { translationKeys as keys } from "../src/.translations";
import packs from "../src/.translations/packs.json";

test("every key of the UI has a text in each language pack", () => {
  expect(Object.keys(packs)).toEqual(["ja", "zh-CN", "zh-TW"]);
  for (const [tag, value] of Object.entries(packs as Record<string, Record<string, string>>)) {
    // A key the UI gains has no text until `scripts/gen-language.ts` runs again.
    expect(
      keys.filter((key) => !value[key]),
      tag,
    ).toEqual([]);
    expect(Object.keys(value).sort(), tag).toEqual([...keys].sort());
  }
});
