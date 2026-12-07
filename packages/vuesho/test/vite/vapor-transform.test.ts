import { expect, test } from "vitest";
import { vaporPlugin } from "../../src/vite/vapor";

function transform(code: string, id: string): string | undefined {
  const { transform } = vaporPlugin();
  const handler = typeof transform === "object" ? transform.handler : transform!;
  const result = (handler as (code: string, id: string) => { code: string } | undefined).call(
    {},
    code,
    id,
  );
  return result?.code;
}

test("a component of Vue 3.5, which has no Vapor mode, imports nothing", () => {
  const component =
    "<script setup vapor>\nconst a = 1;\n</script>\n<template><p>{{ a }}</p></template>\n";
  expect(transform(component, "/site/src/A.vue")).toBe(undefined);
});
