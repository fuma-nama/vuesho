import { describe, expect, test } from "vitest";
import { resolveMediaAdapter } from "@vuesho/openapi/requests";
import { defaultAdapters } from "../src/requests/media";

describe("Media Adapter Resolution", () => {
  test("resolves exact match", () => {
    const adapter = resolveMediaAdapter("application/json", defaultAdapters);
    expect(adapter).toBe(defaultAdapters["application/json"]);
  });

  test("resolves case-insensitive match", () => {
    const adapter = resolveMediaAdapter("Application/JSON", defaultAdapters);
    expect(adapter).toBe(defaultAdapters["application/json"]);
  });

  test("resolves with charset parameter", () => {
    const adapter = resolveMediaAdapter("application/json; charset=utf-8", defaultAdapters);
    expect(adapter).toBe(defaultAdapters["application/json"]);
  });

  test("resolves +json suffix variants", () => {
    // These all resolve to the adapter of `application/json`.
    const variants = [
      "application/json-patch+json",
      "application/merge-patch+json",
      "application/ld+json",
      "application/vnd.api+json",
      "application/hal+json",
      "application/problem+json",
      "application/vnd.oai.openapi+json",
    ];

    for (const variant of variants) {
      const adapter = resolveMediaAdapter(variant, defaultAdapters);
      expect(adapter, variant).toBe(defaultAdapters["application/json"]);
    }
  });

  test("resolves +xml suffix variants", () => {
    const variants = ["application/soap+xml", "application/rss+xml"];

    for (const variant of variants) {
      const adapter = resolveMediaAdapter(variant, defaultAdapters);
      expect(adapter, variant).toBe(defaultAdapters["application/xml"]);
    }
  });

  test("resolves text/plain with parameters", () => {
    const adapter = resolveMediaAdapter("text/plain; charset=utf-8", defaultAdapters);
    expect(adapter).toBe(defaultAdapters["text/plain"]);
    // The text itself, not a JSON string.
    expect(adapter?.encode({ body: 'say "hi"' })).toBe('say "hi"');
  });

  test("returns undefined for unsupported media type", () => {
    const adapter = resolveMediaAdapter("application/yaml", defaultAdapters);
    expect(adapter).toBeUndefined();
  });

  test("returns undefined for unsupported +suffix", () => {
    const adapter = resolveMediaAdapter("application/custom+yaml", defaultAdapters);
    expect(adapter).toBeUndefined();
  });
});
