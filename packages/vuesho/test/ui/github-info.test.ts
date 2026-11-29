import { expect, onTestFinished, test, vi } from "vitest";
import { fetchRepositoryInfo } from "../../src/ui/components/github-info";

// `GithubInfo` fetches in the browser, where a header that CORS doesn't safelist, like `Content-Type` on a `GET`, sends a
// preflight request before each first fetch of a repository.
test("the request of a repository's numbers is a simple request, with the token as its only header", async () => {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
    Response.json({ stargazers_count: 12, forks_count: 3 }),
  );
  vi.stubGlobal("fetch", fetch);
  onTestFinished(() => void vi.unstubAllGlobals());

  expect(await fetchRepositoryInfo({ owner: "acme", repo: "docs" })).toEqual({
    stars: 12,
    forks: 3,
  });
  const [url, init] = fetch.mock.calls[0]!;
  expect(url).toBe("https://api.github.com/repos/acme/docs");
  expect([...new Headers(init?.headers)]).toEqual([]);
  expect(init).not.toHaveProperty("next");

  await fetchRepositoryInfo({ owner: "acme", repo: "docs", token: "t" });
  expect([...new Headers(fetch.mock.calls[1]![1]?.headers)]).toEqual([
    ["authorization", "Bearer t"],
  ]);
});
