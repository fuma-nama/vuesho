// The values of a form are reactive: a computed that reads a field follows its edits, as a render does, and a request
// reads them as plain data.
import { expect, test } from "vitest";
import { computed, createApp, effectScope, isReactive, nextTick } from "vue";
import { DataEngine, useFieldValue, useListener, useStf } from "@vuesho/stf";

/** Runs composables as the setup of a component runs them, with their effects stopped by the returned function. */
function setup<T>(fn: () => T): [T, () => void] {
  const scope = effectScope();
  const result = createApp({}).runWithContext(() => scope.run(fn)!);
  return [result, () => scope.stop()];
}

test("a computed that reads a field follows its edits, even before the field exists", () => {
  const engine = new DataEngine({ body: {} });
  const name = computed(() => engine.get(["body", "name"]));
  expect(name.value).toBeUndefined();

  engine.init(["body", "name"], "Rex");
  expect(name.value).toBe("Rex");
  engine.update(["body", "name"], "Max");
  expect(name.value).toBe("Max");
  engine.delete(["body", "name"]);
  expect(name.value).toBeUndefined();
  engine.update([], { body: { name: "Bo" } });
  expect(name.value).toBe("Bo");
});

test("`init` creates the objects and arrays of the path, and keeps a value that is set", () => {
  const engine = new DataEngine();
  expect(engine.init(["a", "list", 1, "x"], () => 1)).toBe(1);
  expect(engine.getData()).toEqual({ a: { list: [undefined, { x: 1 }] } });
  expect(engine.init(["a", "list", 1, "x"], 2)).toBe(1);
});

test("`update` sets a field whose parent exists, and `delete` moves the items after the one it removes", () => {
  const engine = new DataEngine({ tags: ["a", "b", "c"], meta: {} });
  expect(engine.update(["meta", "k"], 1)).toBe(true);
  expect(engine.update(["missing", "k"], 1)).toBe(false);
  expect(engine.delete(["tags", 0])).toBe("a");
  expect(engine.delete(["meta", "k"])).toBe(1);
  expect(engine.getData()).toEqual({ tags: ["b", "c"], meta: {} });
  // An inherited property isn't a field.
  expect(engine.get(["meta", "toString"])).toBeUndefined();
});

test("a field named `__proto__` is an own property, and the prototype stays", () => {
  const engine = new DataEngine({ body: {} });
  const { body } = engine.getData() as { body: object };
  engine.init(["body", "__proto__"], { polluted: true });
  expect(Object.getPrototypeOf(body)).toBe(Object.prototype);
  expect(Object.hasOwn(body, "__proto__")).toBe(true);
  expect(engine.get(["body", "__proto__"])).toEqual({ polluted: true });

  engine.update(["body", "__proto__"], 1);
  expect(engine.get(["body", "__proto__"])).toBe(1);
  expect(Object.getPrototypeOf(body)).toBe(Object.prototype);
  expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
});

test("`getData()` gives the plain values, which a request can clone", () => {
  const engine = new DataEngine({ body: { tags: ["a"] } });
  engine.init(["body", "meta"], { k: 1 });
  expect(isReactive(engine.get(["body"]))).toBe(true);
  const data = engine.getData() as { body: object };
  expect(isReactive(data)).toBe(false);
  expect(isReactive(data.body)).toBe(false);
  expect(structuredClone(data)).toEqual({ body: { tags: ["a"], meta: { k: 1 } } });
});

test("`reset` replaces the values and resets the namespaces", () => {
  const engine = new DataEngine({ a: 1 });
  const namespace = engine.namespace(
    "ui",
    { open: false },
    {
      reset: ({ engine }) => engine.update([], { open: false }),
    },
  );
  namespace.update(["open"], true);
  engine.reset({ a: 2 });
  expect(engine.getData()).toEqual({ a: 2 });
  expect(namespace.getData()).toEqual({ open: false });
});

test("`useFieldValue` gives the value a field holds, which an edit inside it doesn't replace", () => {
  const stf = useStf({ defaultValues: {} });
  const [[body, setBody], stop] = setup(() =>
    useFieldValue(["body"], { stf, defaultValue: { tags: [] } }),
  );
  expect(body.value).toEqual({ tags: [] });
  expect(isReactive(body.value)).toBe(false);

  const before = body.value;
  stf.dataEngine.init(["body", "tags", 0], "a");
  expect(body.value).toBe(before);
  const next = { tags: ["b"] };
  setBody(next);
  expect(body.value).toBe(next);
  expect(stf.dataEngine.getData()).toEqual({ body: { tags: ["b"] } });
  stop();
});

test("`useFieldValue` with `compute` follows what it reads, and `useListener` follows every edit", async () => {
  const stf = useStf({ defaultValues: { body: { tags: [] } } });
  let updates = 0;
  const [count, stop] = setup(() => {
    useListener({ stf, onUpdate: () => updates++ });
    return useFieldValue(["body", "tags"], {
      stf,
      compute: (value) => (Array.isArray(value) ? value.length : 0),
    })[0];
  });
  expect(count.value).toBe(0);

  stf.dataEngine.init(["body", "tags", 0], "a");
  expect(count.value).toBe(1);
  await nextTick();
  expect(updates).toBe(1);

  stf.dataEngine.update(["body", "tags", 0], "b");
  await nextTick();
  expect(updates).toBe(2);
  stop();
});
