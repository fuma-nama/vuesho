import { expect, test } from "vitest";
import { netlifyImage } from "../../src/image/netlify";
import { toRemotePatternSource, type RemotePattern } from "../../src/image/patterns";

const cases: [RemotePattern, string, boolean][] = [
  [{ hostname: "example.com" }, "https://example.com/a.png", true],
  [{ hostname: "example.com" }, "https://cdn.example.com/a.png", false],
  [{ hostname: "*.example.com" }, "https://cdn.example.com/a.png", true],
  [{ hostname: "*.example.com" }, "https://a.cdn.example.com/a.png", false],
  [{ hostname: "**.example.com" }, "https://a.cdn.example.com/a.png", true],
  [{ hostname: "**.example.com" }, "https://example.com/a.png", false],
  [{ hostname: "**" }, "http://localhost:8080/a.png", true],
  [{ protocol: "https", hostname: "example.com" }, "http://example.com/a.png", false],
  [{ hostname: "example.com", port: "" }, "https://example.com:8080/a.png", false],
  [{ hostname: "example.com", port: "8080" }, "https://example.com:8080/a.png", true],
  [
    { hostname: "example.com", pathname: "/avatars/**" },
    "https://example.com/avatars/a/b.png",
    true,
  ],
  [{ hostname: "example.com", pathname: "/avatars/**" }, "https://example.com/other/a.png", false],
  [
    { hostname: "example.com", pathname: "/avatars/*" },
    "https://example.com/avatars/a/b.png",
    false,
  ],
  [{ hostname: "example.com", pathname: "/avatars/*" }, "https://example.com/avatars/b.png", true],
  [{ hostname: "example.com", search: "" }, "https://example.com/a.png?v=1", false],
  [{ hostname: "example.com", search: "?v=1" }, "https://example.com/a.png?v=1", true],
  // A label of the host ends at the host, so it can't take a path or a port.
  [
    { hostname: "example.*", pathname: "/allowed/**" },
    "https://example.com/evil/allowed/x.png",
    false,
  ],
  [{ hostname: "**", port: "", pathname: "/a/**" }, "https://evil.com:8080/a/x.png", false],
  [{ hostname: "cdn.*", port: "" }, "https://cdn.com:9000/x.png", false],
  [{ hostname: "*.example.com", pathname: "/img/**" }, "https://a.example.com/img/x.png", true],
  [{ hostname: "**.example.com" }, "https://user@a.example.com/a.png", false],
];

test("the regular expression of a remote pattern names URLs as `remotePatterns` of `next/image` documents", () => {
  for (const [pattern, url, expected] of cases) {
    expect(
      new RegExp(toRemotePatternSource(pattern)).test(url),
      `${JSON.stringify(pattern)} ${url}`,
    ).toBe(expected);
  }
});

test("`netlifyImage()` writes its patterns as the regular expressions of `remote_images`", () => {
  const plugin = netlifyImage({
    remotePatterns: [{ protocol: "https", hostname: "**.example.com", pathname: "/a/**" }],
  });
  expect(plugin.nitro).toEqual({
    netlify: {
      config: {
        images: {
          remote_images: [
            "^https://(?:[^./:?#@]+\\.)+example\\.com(?::\\d+)?/a(?:/[^?#]*)?(?:\\?.*)?$",
          ],
        },
      },
    },
  });
});
