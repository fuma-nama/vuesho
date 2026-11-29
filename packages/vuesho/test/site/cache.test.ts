import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, test } from "vitest";
import { createCache } from "../../src/site/cache";

const tmp = mkdtempSync(path.join(tmpdir(), "vuesho-cache-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

test("a value is made once for its keys, which `read()` and `write()` reach too", () => {
  const cache = createCache<number>();
  let made = 0;
  const key = {};
  expect(cache([key, "a"], () => ++made)).toBe(1);
  expect(cache([key, "a"], () => ++made)).toBe(1);
  expect(cache([key, "b"], () => ++made)).toBe(2);
  expect(cache.read([key, "a"])).toBe(1);
  expect(cache.read([key, "c"])).toBeUndefined();
  cache.write([key, "a"], 5);
  expect(cache([key, "a"], () => ++made)).toBe(5);
});

test("a promise that rejects is forgotten", async () => {
  const cache = createCache<Promise<number>>();
  await expect(cache(["a"], () => Promise.reject(new Error("fails")))).rejects.toThrow("fails");
  await expect(cache(["a"], async () => 1)).resolves.toBe(1);
});

test("with `persistIn`, the next build reads the values from the folder", () => {
  const dir = path.join(tmp, "persisted");
  const first = createCache<{ a: number[] } | null>({ persistIn: dir });
  expect(first(["a", 1], () => ({ a: [1] }))).toEqual({ a: [1] });
  first.write(["b"], null);
  expect(readdirSync(dir)).toEqual([
    expect.stringMatching(/^[0-9a-f]{16}\.json$/),
    expect.stringMatching(/^[0-9a-f]{16}\.json$/),
  ]);

  const second = createCache<{ a: number[] } | null>({ persistIn: dir });
  expect(second(["a", 1], () => ({ a: [0] }))).toEqual({ a: [1] });
  expect(second(["b"], () => ({ a: [0] }))).toBeNull();
  expect(second.read(["c"])).toBeUndefined();
});

test("with `persistIn`, a key or a value that JSON can't hold fails, naming the fix", () => {
  const dir = path.join(tmp, "json");
  const cache = createCache<unknown>({ persistIn: dir });
  expect(() => cache([{ a: new Map() }], () => 1)).toThrow(
    "The cache in `" +
      dir +
      "` keeps JSON, and its keys hold a Map: give strings, numbers, booleans, `null`, arrays and plain objects.",
  );
  expect(() => cache.write(["a"], [1, undefined])).toThrow(
    "its values hold `undefined` in an array",
  );
  expect(() => cache.write(["a"], { a: () => 1 })).toThrow("its values hold a function");
  expect(() => cache.write(["a"], Number.NaN)).toThrow("its values hold NaN");
  expect(() => cache.write(["a"], { a: new Date(0) })).toThrow("its values hold a Date");
  // A persisted value is made at once, so a promise fails as any other class.
  expect(() => cache(["a"], async () => 1)).toThrow("its values hold a Promise");
  // A property of `undefined` is left out, as JSON does.
  cache.write(["a"], { a: 1, b: undefined });
  expect(cache.read(["a"])).toEqual({ a: 1 });
  expect(readdirSync(dir).map((file) => readFileSync(path.join(dir, file), "utf8"))).toEqual([
    '{"a":1}',
  ]);
});

test("a cache with `enabled: false` keeps nothing", () => {
  const dir = path.join(tmp, "disabled");
  let made = 0;
  const memory = createCache<number>({ enabled: false });
  expect([memory(["a"], () => ++made), memory(["a"], () => ++made)]).toEqual([1, 2]);
  memory.write(["a"], 5);
  expect(memory.read(["a"])).toBeUndefined();

  const persisted = createCache<number>({ persistIn: dir, enabled: false });
  persisted.write(["a"], 5);
  expect(persisted(["a"], () => 6)).toBe(6);
  expect(readdirSync(tmp)).not.toContain("disabled");
});
