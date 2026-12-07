import { afterEach, describe, expect, test, vi } from "vitest";
import { createSite, type PageContent, type Plugin } from "vuesho/config";
import { packs, translationKeys } from "../src/.translations";
import { feedbackPlugin } from "../src";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { serve } from "@vuesho/testing/serve";

const action = vi.fn(async () => ({ githubUrl: "https://github.com/acme/docs/discussions/1" }));
afterEach(() => void action.mockClear());

function site(plugins: Plugin[], options?: Parameters<typeof serve>[1]) {
  const app = createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] })
    .plugins({ name: "body", getPageBody: () => ({ html: "<p>Home</p>" }) }, ...plugins)
    .config({});
  return serve(app, options);
}

const post = (body: unknown) => ({
  method: "POST",
  body: typeof body === "string" ? body : JSON.stringify(body),
});
const page = { opinion: "good", url: "http://localhost/", message: "Clear." };
const block = { url: "http://localhost/", blockId: "abc", blockBody: "Text.", message: "Typo." };

test("text feedback gives the blocks of the pages of a site their ids", async () => {
  const root = await writeProject(
    {
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { feedbackPlugin } from "@vuesho/feedback";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(
  feedbackPlugin({ onTextFeedbackAction: async () => ({}) }),
);
`,
      "content/index.md": "---\ntitle: Home\n---\n\nRun it.\n\n- Then this.\n",
    },
    undefined,
    ["@vuesho/feedback"],
  );
  const origin = await listenDev(await startDev(root));
  const html = await (await fetch(origin)).text();
  const blocks = [...html.matchAll(/<(p|li) ([^>]*data-block="feedback"[^>]*)>/g)].map(
    ([, tag, attributes]) => `${tag} ${attributes}`,
  );
  expect(blocks).toEqual([
    expect.stringMatching(/^p id="[\w-]+" data-block="feedback"$/),
    expect.stringMatching(/^li id="[\w-]+" data-block="feedback"$/),
  ]);
});

test("every pack has a text for every key of the forms", async () => {
  const keys = [...translationKeys].toSorted();
  for (const [tag, load] of Object.entries(packs)) {
    expect(Object.keys(await load()).toSorted(), tag).toEqual(keys);
  }
});

describe("the routes", () => {
  test("a route for each action given, which answers with what the action returns", async () => {
    const get = site([feedbackPlugin({ onPageFeedbackAction: action })]);
    const response = await get("/api/feedback/page", post({ ...page, extra: true }));
    expect(await response.json()).toEqual({
      githubUrl: "https://github.com/acme/docs/discussions/1",
    });
    expect(action).toHaveBeenCalledWith(page);
    expect((await get("/api/feedback/text", post(block))).status).toBe(404);

    const text = site([feedbackPlugin({ onTextFeedbackAction: action })]);
    expect((await text("/api/feedback/text", post(block))).status).toBe(200);
    expect(action).toHaveBeenLastCalledWith(block);
  });

  test.each([
    ["invalid JSON", "{"],
    ["a missing field", { url: "http://localhost/", opinion: "good" }],
    ["a bad URL", { ...page, url: "/docs" }],
    ["an unknown opinion", { ...page, opinion: "fine" }],
  ])("answers 400 to %s", async (_, body) => {
    const get = site([feedbackPlugin({ onPageFeedbackAction: action })]);
    const response = await get("/api/feedback/page", post(body));
    expect(response.status).toBe(400);
    expect(await response.text()).toBe("invalid body type");
    expect(action).not.toHaveBeenCalled();
  });

  test("a `Response` an action throws is the answer", async () => {
    const get = site([
      feedbackPlugin({
        async onPageFeedbackAction() {
          throw new Response("Too Many Requests", { status: 429 });
        },
      }),
    ]);
    const response = await get("/api/feedback/page", post(page));
    expect(response.status).toBe(429);
    expect(await response.text()).toBe("Too Many Requests");
  });

  test("a middleware of the site limits the requests of a route before the body is read", async () => {
    const get = site([
      feedbackPlugin({ onPageFeedbackAction: action }),
      {
        name: "site:rate-limit",
        middleware: {
          handle: (request, next, { page }) =>
            page === "/api/feedback/page" && request.headers.get("x-limited")
              ? Promise.resolve(new Response("Too Many Requests", { status: 429 }))
              : next(),
        },
      },
    ]);
    const limited = await get("/api/feedback/page", {
      ...post("{"),
      headers: { "x-limited": "1" },
    });
    expect(limited.status).toBe(429);
    expect(action).not.toHaveBeenCalled();
    expect((await get("/api/feedback/page", post(page))).status).toBe(200);
    expect(action).toHaveBeenCalledWith(page);
  });
});

const feedbackOf = (content: PageContent) => (content.pageData as { feedback?: unknown }).feedback;

describe("the page data", () => {
  test("a content page has the URLs of the routes, with the base path", async () => {
    const get = site([feedbackPlugin({ onPageFeedbackAction: action })], { base: "/docs/" });
    const content = (await get.content("/"))!;
    expect(feedbackOf(content)).toEqual({ page: "/docs/api/feedback/page" });

    const both = site([
      feedbackPlugin({ onPageFeedbackAction: action, onTextFeedbackAction: action }),
    ]);
    const all = (await both.content("/"))!;
    expect(feedbackOf(all)).toEqual({
      page: "/api/feedback/page",
      text: "/api/feedback/text",
    });
  });

  test("another page has none, like the not found page", async () => {
    const get = site([feedbackPlugin({ onPageFeedbackAction: action })]);
    const content = (await get.content("/404"))!;
    expect(content.kind).toBe("not-found");
    expect(feedbackOf(content)).toBeUndefined();
  });
});
