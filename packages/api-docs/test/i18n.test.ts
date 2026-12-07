import { expect, test } from "vitest";
import { packs, translationKeys as keys } from "../src/.translations";

test("every key of the UI has a text in each language pack", async () => {
  expect(Object.keys(packs)).toContain("zh-CN");
  for (const [tag, load] of Object.entries(packs)) {
    expect(Object.keys(await load()).sort(), tag).toEqual([...keys].sort());
  }
});
