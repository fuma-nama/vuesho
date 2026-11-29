import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createSite, type Plugin } from "vuesho/config";
import { createFetchHandler } from "vuesho/server";
import { emailFeedbackPlugin } from "../src";
import { githubFeedbackPlugin } from "../src/github";

// A mock of `fetch` answers for the APIs of GitHub and Resend.

/** Posts to a route of a site with the plugin. */
function siteOf(plugin: Plugin) {
  const site = createSite({ files: [] }).plugins(plugin);
  const fetch = createFetchHandler({ site });
  return (path: string, body: unknown) =>
    fetch(new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) }));
}

const page = { opinion: "good", url: "http://localhost/docs/install", message: "Clear." };
const block = {
  url: "http://localhost/docs/install",
  blockId: "abc",
  blockBody: "Run it.",
  message: "Which folder?",
};

afterEach(() => void vi.restoreAllMocks());

describe("GitHub Discussions", () => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const storage = { owner: "acme", repo: "docs", category: "Feedback" };

  function github({
    discussions = [] as { id: string; title: string; url: string }[],
    categories = [{ id: "cat", name: "Feedback" }],
  } = {}) {
    const requests: {
      path: string;
      auth: string;
      body?: { query: string; variables: Record<string, unknown> };
    }[] = [];
    let tokens = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const path = new URL(String(input)).pathname;
      const auth = new Headers(init?.headers).get("Authorization") ?? "";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, auth, body });
      // GitHub reads a GraphQL request as JSON only with this content type.
      if (body && new Headers(init?.headers).get("Content-Type") !== "application/json")
        return new Response("Problems parsing JSON", { status: 400 });
      if (path === "/repos/acme/docs/installation") return Response.json({ id: 7 });
      if (path === "/app/installations/7/access_tokens")
        return Response.json({
          token: `token-${++tokens}`,
          expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        });
      const { query } = body;
      if (query.includes("repository("))
        return Response.json({
          data: { repository: { id: "repo", discussionCategories: { nodes: categories } } },
        });
      if (query.includes("search("))
        return Response.json({ data: { search: { nodes: discussions } } });
      if (query.includes("addDiscussionComment"))
        return Response.json({
          data: { addDiscussionComment: { comment: { id: "c", url: "https://github.com/c" } } },
        });
      return Response.json({
        data: { createDiscussion: { discussion: { id: "d", url: "https://github.com/d" } } },
      });
    });
    return requests;
  }

  test("a comment on the discussion of the page, with the values in the variables of GraphQL", async () => {
    const requests = github({
      discussions: [
        { id: "other", title: "Feedback for /docs/install/more", url: "" },
        { id: "thread", title: "Feedback for /docs/install", url: "https://github.com/t" },
      ],
    });
    const send = siteOf(githubFeedbackPlugin({ appId: "1", privateKey, storage }));
    const response = await send("/api/feedback/text", block);
    expect(await response.json()).toEqual({ githubUrl: "https://github.com/c" });

    // The app signs a JWT to get the installation token, which the GraphQL requests use.
    expect(requests[0]!.auth).toMatch(/^Bearer ey/);
    const graphql = requests.filter((request) => request.path === "/graphql");
    expect(graphql.every((request) => request.auth === "Bearer token-1")).toBe(true);
    expect(graphql.map((request) => request.body!.variables)).toEqual([
      { owner: "acme", repo: "docs" },
      { query: '"Feedback for /docs/install" in:title repo:acme/docs author:@me' },
      {
        discussionId: "thread",
        body: "> Run it.\n\nWhich folder?\n\n> [Forwarded from user feedback](http://localhost/docs/install#abc).",
      },
    ]);
    // No value is written into a query: values go in its variables.
    for (const { body } of graphql) expect(body!.query).not.toMatch(/acme|install|Which/);
  });

  test.each([
    ["PKCS#1, as GitHub gives it", "pkcs1"],
    ["PKCS#8", "pkcs8"],
    ["PKCS#1 on one line, as in an environment variable", "pkcs1-line"],
  ] as const)("the JWT of the app, signed with RS256 from a key in %s", async (_, format) => {
    const keys = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: format === "pkcs8" ? "pkcs8" : "pkcs1", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const key = format === "pkcs1-line" ? keys.privateKey.replace(/\n/g, "\\n") : keys.privateKey;
    const requests = github({
      discussions: [{ id: "thread", title: "Feedback for /docs/install", url: "" }],
    });
    const send = siteOf(githubFeedbackPlugin({ appId: "42", privateKey: key, storage }));
    await send("/api/feedback/text", block);

    const jwt = requests[0]!.auth.slice("Bearer ".length);
    const [header, payload, signature] = jwt.split(".") as [string, string, string];
    const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
    expect(read(header)).toEqual({ alg: "RS256", typ: "JWT" });
    const { iat, exp, iss } = read(payload);
    expect(iss).toBe("42");
    expect(exp - iat).toBe(600);
    expect(Math.abs(iat - (Date.now() / 1000 - 30))).toBeLessThan(5);
    expect(
      verify(
        "sha256",
        Buffer.from(`${header}.${payload}`),
        keys.publicKey,
        Buffer.from(signature, "base64url"),
      ),
    ).toBe(true);
  });

  test("a discussion created for a page without one, and the token and the repository read once", async () => {
    const requests = github();
    const send = siteOf(githubFeedbackPlugin({ appId: "1", privateKey, storage }));
    expect(await (await send("/api/feedback/page", page)).json()).toEqual({
      githubUrl: "https://github.com/d",
    });
    expect(requests.at(-1)!.body!.variables).toEqual({
      repositoryId: "repo",
      categoryId: "cat",
      title: "Feedback for /docs/install",
      body: "[good] Clear.\n\n> Forwarded from user feedback.",
    });

    requests.length = 0;
    await send("/api/feedback/page", page);
    expect(requests.map((request) => request.path)).toEqual(["/graphql", "/graphql"]);
  });

  test("the installation token is kept until a minute before it expires", async () => {
    const requests = github();
    const send = siteOf(githubFeedbackPlugin({ appId: "1", privateKey, storage }));
    await send("/api/feedback/page", page);
    await send("/api/feedback/page", page);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 3_600_000 - 30_000);
    await send("/api/feedback/page", page);
    const tokens = requests.filter((request) => request.path.endsWith("/access_tokens"));
    expect(tokens).toHaveLength(2);
    expect(requests.at(-1)!.auth).toBe("Bearer token-2");
  });

  test("a 500 naming the category the repository lacks", async () => {
    github({ categories: [{ id: "cat", name: "General" }] });
    const send = siteOf(githubFeedbackPlugin({ appId: "1", privateKey, storage }));
    const response = await send("/api/feedback/page", page);
    expect(response.status).toBe(500);
    expect(await response.text()).toBe('Please create a "Feedback" category in GitHub Discussion');
  });

  test("the plugin is created without its keys, and a request fails naming them", async () => {
    const requests = github();
    const send = siteOf(
      githubFeedbackPlugin({ appId: undefined as never, privateKey: "", storage }),
    );
    await expect(send("/api/feedback/page", page)).rejects.toThrow(
      "`appId` and `privateKey` of `githubFeedbackPlugin()` are empty",
    );
    expect(requests).toEqual([]);
  });
});

describe("email", () => {
  test("an email through Resend, and the status and the reason of Resend on a failure", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ id: "email" }))
      .mockResolvedValueOnce(new Response("The domain is not verified", { status: 403 }));
    const send = siteOf(
      emailFeedbackPlugin({ apiKey: "re_key", from: "a@acme.dev", to: "b@acme.dev" }),
    );
    expect(await (await send("/api/feedback/text", block)).json()).toEqual({
      emailSent: true,
    });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init!.headers).get("Authorization")).toBe("Bearer re_key");
    expect(JSON.parse(String(init!.body))).toEqual({
      from: "a@acme.dev",
      to: ["b@acme.dev"],
      subject: "[Docs feedback] text on /docs/install",
      text: "Which folder?\n\nQuoted selection:\n> Run it.\n\n> [Forwarded from user feedback](http://localhost/docs/install#abc).",
    });

    const response = await send("/api/feedback/page", page);
    expect(response.status).toBe(403);
    expect(await response.text()).toBe("The domain is not verified");
  });

  test("a request without the key fails naming it", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const send = siteOf(emailFeedbackPlugin({ apiKey: "", from: "a", to: ["b"] }));
    await expect(send("/api/feedback/page", page)).rejects.toThrow(
      "`apiKey` of `emailFeedbackPlugin()` is empty",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
