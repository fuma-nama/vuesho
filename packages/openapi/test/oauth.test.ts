import { expect, test, vi } from "vitest";
import { createSite } from "vuesho/config";
import { serve } from "@vuesho/testing/serve";
import { openapiPlugin } from "../src";

function siteOf(oauth: true | { path?: string }, base?: string) {
  return serve(createSite({ files: [] }).plugins(openapiPlugin({ oauth })), { base });
}

test("the OAuth page sends users back to the page that started the flow, with a script by URL", async () => {
  const get = siteOf(true);
  const page = await get("/_openapi/oauth.html");
  expect(page.headers.get("content-type")).toBe("text/html");
  expect(page.headers.get("referrer-policy")).toBe("no-referrer");
  expect(await page.text()).toBe(
    '<meta name="referrer" content="no-referrer"><script src="/_openapi/oauth.js"></script>',
  );

  const res = await get("/_openapi/oauth.js");
  expect(res.headers.get("content-type")).toBe("text/javascript");
  const script = new Function("sessionStorage", "location", await res.text());
  const run = (page: string | null) => {
    const stored = new Map<string, string>();
    const location = {
      href: "https://docs.example.com/_openapi/oauth.html?code=abc#x",
      origin: "https://docs.example.com",
      replace: vi.fn(),
    };
    script({ getItem: () => page, setItem: stored.set.bind(stored) }, location);
    return { replaced: location.replace.mock.calls, stored: Object.fromEntries(stored) };
  };

  // The answer is handed over in `sessionStorage`, not in the address of the page.
  expect(run("/docs/a")).toEqual({
    replaced: [["https://docs.example.com/docs/a"]],
    stored: {
      "vuesho-openapi-oauth-returned": "https://docs.example.com/_openapi/oauth.html?code=abc#x",
    },
  });
  // It stays on the site, even for a path that looks like a protocol-relative URL.
  expect(run("//evil.example").replaced).toEqual([["https://docs.example.com//evil.example"]]);
  expect(run(null)).toEqual({ replaced: [], stored: {} });
});

test("a build generates the page and its script, under the base path and at `path`", async () => {
  const get = siteOf({ path: "/auth/callback" }, "/base/");
  const { files } = await get.build();
  expect(new TextDecoder().decode(files.get("/auth/callback.html") as Uint8Array)).toBe(
    '<meta name="referrer" content="no-referrer"><script src="/base/auth/callback.js"></script>',
  );
  expect(files.has("/auth/callback.js")).toBe(true);
});
