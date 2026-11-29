import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { readMintlifyDocs } from "../src/docs-json";

function project(files: Record<string, unknown>): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "vuesho-mintlify-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const [file, value] of Object.entries(files)) {
    writeFileSync(path.join(root, file), JSON.stringify(value));
  }
  return root;
}

const base = { theme: "mint", name: "Docs", colors: { primary: "#000000" } };

test("`$ref` reads another JSON file of the project, merged with the keys next to it", () => {
  const root = project({
    "navigation.json": { pages: ["intro"], groups: [{ group: "Guides", pages: ["setup"] }] },
    "docs.json": {
      ...base,
      navigation: { $ref: "./navigation.json", languages: [{ language: "en", pages: ["intro"] }] },
    },
  });
  const docs = readMintlifyDocs({ root });
  expect(docs.navigation.pages).toEqual(["intro"]);
  expect(docs.navigation.groups).toEqual([{ group: "Guides", pages: ["setup"] }]);
  expect(docs.navigation.languages).toHaveLength(1);
});

test("a `$ref` outside the project, or to itself, fails naming the file", () => {
  const outside = project({ "docs.json": { ...base, navigation: { $ref: "../../outside.json" } } });
  expect(() => readMintlifyDocs({ root: outside })).toThrow("leads outside the project");
  const loop = project({
    "a.json": { $ref: "./b.json" },
    "b.json": { $ref: "./a.json" },
    "docs.json": { ...base, navigation: { $ref: "./a.json" } },
  });
  expect(() => readMintlifyDocs({ root: loop })).toThrow("references itself");
});

test("a `$ref` to a file whose name starts with two dots stays in the project", () => {
  const root = project({
    "..shared.json": { pages: ["intro"] },
    "docs.json": { ...base, navigation: { $ref: "./..shared.json" } },
  });
  expect(readMintlifyDocs({ root }).navigation.pages).toEqual(["intro"]);
});

test("an invalid docs.json fails with each problem at its key, and other keys stay", () => {
  const missing = project({ "docs.json": { theme: "mint", colors: { primary: "#000" } } });
  expect(() => readMintlifyDocs({ root: missing })).toThrow(
    /isn't a valid docs.json of Mintlify:\n- name:/,
  );
  const extra = project({ "docs.json": { ...base, navigation: {}, somethingNew: { a: 1 } } });
  expect(readMintlifyDocs({ root: extra })).toMatchObject({ somethingNew: { a: 1 } });
});
