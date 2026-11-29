// The code samples are those of `@fumadocs/graphql`, which the build bundles and Fumadocs tests. These check the
// registry the page gets, with its types.
import { expect, test } from "vitest";
import {
  type CodeUsageData,
  createCodeUsageGeneratorRegistry,
  registerDefaultCodeUsages,
} from "../src/codegen";

const registry = registerDefaultCodeUsages(createCodeUsageGeneratorRegistry());

test("the default generators, each of which writes the request", () => {
  expect(
    Array.from(registry.map(), ([id, { label, lang }]) => `${id}: ${label} (${lang})`),
  ).toEqual([
    "curl: cURL (bash)",
    "js: JavaScript (js)",
    "go: Go (go)",
    "python: Python (python)",
    "java: Java (java)",
    "csharp: C# (csharp)",
    "rust: Rust (rust)",
  ]);
  const data: CodeUsageData = {
    url: "https://api.example.com/graphql",
    query: "query Orders {\n  orders {\n    id\n  }\n}",
    headers: { Authorization: "Bearer <token>" },
  };
  for (const generator of registry.map().values()) {
    expect(generator.generate(data, undefined)).toContain("https://api.example.com/graphql");
  }
});

test("a registry inherits the generators of another", () => {
  const own = createCodeUsageGeneratorRegistry(registry);
  own.add("sdk", { lang: "ts", generate: ({ query }) => `await client.request(\`${query}\`);` });
  expect(own.get("sdk")).toBeDefined();
  expect(own.get("curl")).toBe(registry.get("curl"));
  expect(registry.get("sdk")).toBeUndefined();
});
