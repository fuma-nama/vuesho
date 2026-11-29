import { expect, test } from "vitest";
import type { MintlifyRedirect } from "../src/docs-json";
import {
  createRedirects as compile,
  parseRedirects,
  redirectRules as rulesOf,
} from "../src/redirects";

const createRedirects = (redirects: MintlifyRedirect[]) => compile(parseRedirects(redirects));
const redirectRules = (redirects: MintlifyRedirect[]) => rulesOf(parseRedirects(redirects));

test("an exact path redirects, with or without its trailing slash", () => {
  const match = createRedirects([{ source: "/old", destination: "/new" }]);
  expect(match("/old")).toEqual({ destination: "/new", permanent: true });
  expect(match("/old/")).toEqual({ destination: "/new", permanent: true });
  expect(match("/other")).toBeUndefined();
  expect(match("/old/nested")).toBeUndefined();
});

test("`:param` matches one segment, and `:param*` the rest of the path", () => {
  const one = createRedirects([{ source: "/guides/:slug", destination: "/docs/:slug" }]);
  expect(one("/guides/setup")).toEqual({ destination: "/docs/setup", permanent: true });
  expect(one("/guides/setup/extra")).toBeUndefined();
  expect(one("/guides")).toBeUndefined();
  const rest = createRedirects([{ source: "/beta/:slug*", destination: "/v2/:slug*" }]);
  expect(rest("/beta/a/b/c")).toEqual({ destination: "/v2/a/b/c", permanent: true });
  expect(rest("/beta")).toEqual({ destination: "/v2", permanent: true });
});

test("a full URL stays a destination, and `permanent: false` is temporary", () => {
  const match = createRedirects([
    { source: "/external/:slug*", destination: "https://example.com/:slug*" },
    { source: "/a/:slug", destination: "/first/:slug", permanent: false },
  ]);
  expect(match("/external/docs/page")).toEqual({
    destination: "https://example.com/docs/page",
    permanent: true,
  });
  expect(match("/a/b")).toEqual({ destination: "/first/b", permanent: false });
});

test("a partial wildcard matches the rest of one segment, which `*` of the destination takes", () => {
  const match = createRedirects([
    { source: "/articles/concepts-*", destination: "/collections/overview" },
    { source: "/old/article-*", destination: "/new/article-*" },
  ]);
  expect(match("/articles/concepts-getting-started")).toEqual({
    destination: "/collections/overview",
    permanent: true,
  });
  expect(match("/old/article-123")).toEqual({ destination: "/new/article-123", permanent: true });
  // A partial wildcard stays within its segment.
  expect(match("/old/article-123/details")).toBeUndefined();
  expect(match("/old/other-123")).toBeUndefined();
});

test("an exact source wins, then a partial wildcard, then another wildcard, each in the order of the list", () => {
  const match = createRedirects([
    { source: "/a/:slug*", destination: "/rest" },
    { source: "/a/b-*", destination: "/partial" },
    { source: "/a/:slug", destination: "/param" },
    { source: "/a/b-c", destination: "/exact" },
  ]);
  expect(match("/a/b-c")?.destination).toBe("/exact");
  expect(match("/a/b-d")?.destination).toBe("/partial");
  expect(match("/a/x")?.destination).toBe("/rest");
});

test("a source with more than one wildcard fails when the plugin is created, naming the fix", () => {
  expect(() => parseRedirects([{ source: "/:version*/guides/:slug*", destination: "/c" }])).toThrow(
    '[Vuesho] The redirect of "/:version*/guides/:slug*" in docs.json has more than one wildcard, which Mintlify skips: keep one.',
  );
  expect(() => parseRedirects([{ source: "/a-*/b-*", destination: "/c" }])).toThrow(
    "more than one wildcard",
  );
});

test("a redirect of an exact path, or of a rest moved as a whole, is a route rule, and the others run on the server", () => {
  const { rules, others } = redirectRules([
    { source: "/old", destination: "/new" },
    { source: "/beta/:slug*", destination: "/v2/:slug*", permanent: false },
    { source: "/external/:slug*", destination: "https://example.com/docs/:slug*" },
    { source: "/guides/:slug/edit", destination: "/docs/:slug" },
    { source: "/swap/:a*", destination: "/other/:a*/end" },
  ]);
  expect(rules).toEqual({
    "/old": { redirect: { to: "/new", status: 308 } },
    "/beta/**": { redirect: { to: "/v2/**", status: 307 } },
    "/external/**": { redirect: { to: "https://example.com/docs/**", status: 308 } },
  });
  expect(others.map((each) => each.source)).toEqual(["/guides/:slug/edit", "/swap/:a*"]);
});

test("`:param*` before the last segment fails when the plugin is created, naming the fix", () => {
  expect(() => parseRedirects([{ source: "/a/:rest*/b", destination: "/c" }])).toThrow(
    '[Vuesho] The redirect of "/a/:rest*/b" in docs.json has `:rest*` before its last segment, where it matches nothing: move it to the end.',
  );
});

test("redirects that match a path in common run on the server, where the order of Mintlify picks one", () => {
  const { rules, others } = redirectRules([
    { source: "/a/:slug", destination: "/first/:slug" },
    { source: "/a/b", destination: "/second" },
    { source: "/c", destination: "/third" },
    { source: "/d-*", destination: "/fourth" },
    { source: "/d-e", destination: "/fifth" },
  ]);
  expect(rules).toEqual({ "/c": { redirect: { to: "/third", status: 308 } } });
  expect(others.map((each) => each.source)).toEqual(["/a/:slug", "/a/b", "/d-*", "/d-e"]);
});
