// The code samples are those of `@fumadocs/asyncapi`, which the build bundles and Fumadocs tests. These check the
// registry the page gets, with its types, and `createOperationRegistry()`, the port of its `withCodeSamples()`.
import { expect, test } from "vitest";
import {
  createCodeUsageGeneratorRegistry,
  registerDefaultCodeUsages,
  createOperationRegistry,
  type CodeUsageData,
} from "../src/codegen";

const registry = registerDefaultCodeUsages(createCodeUsageGeneratorRegistry());
const data: CodeUsageData = {
  protocol: "wss",
  server: "wss://api.example.com/v1",
  address: "/lights",
  received: true,
  message: { name: "Light measured", payload: { lumens: 3 } },
  bindings: {},
};

test("the default generators write a sample of a supported protocol, and none of another", () => {
  expect(Array.from(registry.map().keys())).toEqual(["js", "python"]);
  for (const generator of registry.map().values()) {
    expect(generator.generate(data, { url: "wss://api.example.com/v1/lights" })).toContain(
      "wss://api.example.com/v1/lights",
    );
    expect(generator.generate({ ...data, protocol: "redis" }, {})).toBe("");
  }
});

test("x-codeSamples of operations", () => {
  const generators = createOperationRegistry(registry, {
    action: "receive",
    channel: {},
    "x-codeSamples": [
      { lang: "python", source: false },
      { lang: "js", label: "SDK", source: "lights.publish()" },
      { lang: "go", source: "package main" },
    ],
  });

  expect(Array.from(generators.map().keys())).toEqual(["js", "go"]);
  expect(generators.get("js")?.label).toBe("SDK");
  expect(generators.get("js")?.generate(data, {})).toBe("lights.publish()");
  // The generators of the page are kept.
  expect(registry.map().size).toBe(2);
});
