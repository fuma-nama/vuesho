import { expect, test } from "vitest";
import { createSite } from "vuesho/config";
import { createSanity, sanityPlugin } from "../src";
import { fakeSanity, type FakeSanity } from "./fixtures/sanity";
import { serve, type Served as Get } from "@vuesho/testing/serve";

const TOKEN = "preview-token";

function siteOf(fake = fakeSanity(), options: { staleTime?: number; base?: string } = {}) {
  const sanity = createSanity({ client: fake.client, docType: "docs", preview: { token: TOKEN } });
  const site = createSite(sanity.source({ staleTime: options.staleTime })).plugins(sanityPlugin());
  return { fake, get: serve(site, { base: options.base }) };
}

/** The draft of the install page, and a document that has only a draft. */
function withDrafts(fake: FakeSanity) {
  fake.drafts = [
    { ...fake.docs[1], _updatedAt: "2026-08-01T00:00:00Z", title: "Install (draft)" },
    {
      _id: "doc-new",
      _type: "docs",
      _updatedAt: "2026-08-01T00:00:00Z",
      title: "New",
      slug: { _type: "slug", current: "new" },
      body: [],
    },
  ];
  return fake;
}

/** Starts a preview as the Presentation tool does, and gives the cookie of the reader. */
async function enable(get: Get, search: string, init?: RequestInit) {
  const response = await get(`/api/sanity/preview?${search}`, init);
  const cookie = response.headers.get("set-cookie");
  return { response, cookie: cookie?.slice(0, cookie.indexOf(";")) };
}

async function titleOf(get: Get, path: string, cookie?: string) {
  const content = await get.content(path, cookie ? { headers: { cookie } } : undefined);
  return content?.kind === "content" ? content.pageData.title : 404;
}

test("the route of the preview checks the secret of the Presentation tool, then sets a signed cookie and redirects", async () => {
  const { get, fake } = siteOf();
  const wrong = await enable(get, "sanity-preview-secret=wrong&sanity-preview-pathname=/guide");
  expect(wrong.response.status).toBe(401);
  expect(wrong.cookie).toBeUndefined();

  const { response, cookie } = await enable(
    get,
    `sanity-preview-secret=${fake.secret}&sanity-preview-pathname=/guide&sanity-preview-perspective=drafts`,
  );
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("/guide?sanity-preview-perspective=drafts");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(cookie).toMatch(/^vuesho-sanity-preview=drafts\.[\da-f]{64}$/);
  expect(response.headers.getSetCookie()[0]).toMatch(/; Path=\/; HttpOnly; SameSite=Lax$/);
});

test("a reader with the cookie reads Sanity's drafts with the token, and any other reader the published documents", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()));
  const { cookie } = await enable(get, `sanity-preview-secret=${fake.secret}`);

  expect(await titleOf(get, "/install")).toBe("Install");
  expect(await titleOf(get, "/new")).toBe(404);
  expect(await titleOf(get, "/install", cookie)).toBe("Install (draft)");
  expect(await titleOf(get, "/new", cookie)).toBe("New");

  const preview = fake.queries.filter((query) => query.token === TOKEN);
  expect(preview.length).toBeGreaterThan(0);
  expect(preview.every((query) => query.perspective === "drafts" && query.useCdn === false)).toBe(
    true,
  );
  // The published documents are read with the client of the site.
  expect(fake.queries.filter((query) => query.token === undefined).length).toBeGreaterThan(0);
});

test("a cookie that the server didn't sign with its token reads the published documents", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()));
  expect(await titleOf(get, "/install", `vuesho-sanity-preview=drafts.${"0".repeat(64)}`)).toBe(
    "Install",
  );

  // A site with another token signs another cookie.
  const other = createSanity({ client: fake.client, docType: "docs", preview: { token: "other" } });
  const { cookie } = await enable(
    serve(createSite(other.source()).plugins(sanityPlugin())),
    `sanity-preview-secret=${fake.secret}`,
  );
  expect(cookie).toMatch(/^vuesho-sanity-preview=drafts\./);
  expect(await titleOf(get, "/install", cookie)).toBe("Install");
});

test("the perspective of the Studio, like a release, is the one of the preview, and `raw` gives Sanity's drafts", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()));
  const release = await enable(
    get,
    `sanity-preview-secret=${fake.secret}&sanity-preview-perspective=rRelease,drafts`,
  );
  expect(release.cookie).toMatch(/^vuesho-sanity-preview=rRelease%2Cdrafts\./);
  expect(await titleOf(get, "/install", release.cookie)).toBe("Install (draft)");
  expect(fake.queries.at(-1)?.perspective).toEqual(["rRelease", "drafts"]);

  const raw = await enable(
    get,
    `sanity-preview-secret=${fake.secret}&sanity-preview-perspective=raw`,
  );
  expect(raw.cookie).toMatch(/^vuesho-sanity-preview=drafts\./);
});

test("a preview queries Sanity's drafts on each request, while the published pages stay for `staleTime`", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()), { staleTime: 60_000 });
  const { cookie } = await enable(get, `sanity-preview-secret=${fake.secret}`);
  await titleOf(get, "/install");
  await titleOf(get, "/install", cookie);
  const lists = () => ({
    published: fake.queries.filter((query) => query.list && query.token === undefined).length,
    preview: fake.queries.filter((query) => query.list && query.token === TOKEN).length,
  });
  const before = lists();

  fake.drafts[0] = {
    ...fake.drafts[0],
    _updatedAt: "2026-08-02T00:00:00Z",
    title: "Install (edit)",
  };
  expect(await titleOf(get, "/install", cookie)).toBe("Install (edit)");
  expect(await titleOf(get, "/install")).toBe("Install");
  expect(lists()).toEqual({ published: before.published, preview: before.preview + 1 });
});

test("a preview keeps the page of a document that didn't change, so its body is fetched once", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()));
  const { cookie } = await enable(get, `sanity-preview-secret=${fake.secret}`);
  await get("/guide", { headers: { cookie: cookie! } });
  const fetched = fake.calls.doc;
  expect(fake.queries.at(-1)).toMatchObject({ list: false, token: TOKEN });
  await get("/guide", { headers: { cookie: cookie! } });
  expect(fake.calls.doc).toBe(fetched);
});

test("the route redirects to a path of the site only, under its base path, with the cookie of a cross-site iframe", async () => {
  const { get, fake } = siteOf(fakeSanity(), { base: "/docs/" });
  const iframe = { "sec-fetch-site": "cross-site", "sec-fetch-dest": "iframe" };
  const response = await get(
    `/docs/api/sanity/preview?sanity-preview-secret=${fake.secret}&sanity-preview-pathname=/.//evil.example`,
    { headers: iframe },
  );
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("/docs/");
  const [signed, live, ...others] = response.headers.getSetCookie();
  expect(signed).toMatch(/; Path=\/docs; HttpOnly; SameSite=None; Secure; Partitioned$/);
  expect(live).toBe("vuesho-sanity-live=1; Path=/docs; SameSite=None; Secure; Partitioned");
  expect(others).toEqual([]);

  const home = await get(`/docs/api/sanity/preview?sanity-preview-secret=${fake.secret}`);
  expect(home.headers.get("location")).toBe("/docs/");
});

test("the route that ends a preview clears the cookie and redirects to the home of the site", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()), { base: "/docs/" });
  const enabled = await get(`/docs/api/sanity/preview?sanity-preview-secret=${fake.secret}`);
  const cookie = enabled.headers.get("set-cookie")!.split(";")[0]!;
  expect(await (await get("/docs/install", { headers: { cookie } })).text()).toContain(
    "Install (draft)",
  );

  const disabled = await get("/docs/api/sanity/preview/disable", { headers: { cookie } });
  expect(disabled.status).toBe(307);
  expect(disabled.headers.get("location")).toBe("/docs/");
  expect(disabled.headers.get("cache-control")).toBe("no-store");
  expect(disabled.headers.getSetCookie()).toEqual([
    "vuesho-sanity-preview=; Path=/docs; HttpOnly; SameSite=Lax; Max-Age=0",
    "vuesho-sanity-live=; Path=/docs; SameSite=Lax; Max-Age=0",
  ]);
  // In the Presentation tool of a Studio on another site, the cookie to clear is the partitioned one.
  const iframe = { "sec-fetch-site": "cross-site", "sec-fetch-dest": "iframe" };
  expect(
    (await get("/docs/api/sanity/preview/disable", { headers: iframe })).headers.getSetCookie()[0],
  ).toBe(
    "vuesho-sanity-preview=; Path=/docs; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0",
  );
});

test("a dataset with `preview` and no published document has the routes of its preview, which shows its drafts", async () => {
  const fake = withDrafts(fakeSanity());
  fake.docs = [];
  const { get } = siteOf(fake);
  expect((await get("/new")).status).toBe(404);
  const { response, cookie } = await enable(get, `sanity-preview-secret=${fake.secret}`);
  expect(response.status).toBe(307);
  expect(await titleOf(get, "/new", cookie)).toBe("New");
  expect((await get("/api/sanity/preview/disable", { headers: { cookie: cookie! } })).status).toBe(
    307,
  );
});

test("a reader without the cookie of a preview gets the published pages with their `Cache-Control`, which a cache keeps by the cookies of the request, and a page of a preview is private", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()), { staleTime: 60_000 });
  const reader = await get("/install");
  expect(reader.headers.get("cache-control")).toBe("public, s-maxage=60");
  expect(reader.headers.get("vary")).toBe("Cookie");
  expect(reader.headers.get("set-cookie")).toBeNull();
  expect(await reader.text()).toContain("Install");

  const { response, cookie } = await enable(get, `sanity-preview-secret=${fake.secret}`);
  // The cookie of the preview is the one a CDN keeps its copies apart by, so the route sets no other.
  expect(response.headers.getSetCookie().map((each) => each.split("=")[0])).toEqual([
    "vuesho-sanity-preview",
    "vuesho-sanity-live",
  ]);
  // The next request of the editor carries the cookie of the preview alone, and gets the drafts.
  const editor = await get("/install", { headers: { cookie: cookie! } });
  expect(editor.headers.get("cache-control")).toBe("private");
  expect(editor.headers.getSetCookie()).toEqual([]);
  expect(await editor.text()).toContain("Install (draft)");
});

test("the pages of a reader in a preview receive the changes of the documents, which the server listens to with the token", async () => {
  const { get, fake } = siteOf(withDrafts(fakeSanity()));
  const { cookie } = await enable(get, `sanity-preview-secret=${fake.secret}`);
  const controller = new AbortController();
  const live = await get("/api/sanity/live", {
    headers: { cookie: cookie! },
    signal: controller.signal,
  });
  expect(live.headers.get("content-type")).toBe("text/event-stream");
  expect(live.headers.get("cache-control")).toBe("no-store");
  expect(fake.listeners).toMatchObject([{ token: TOKEN, includeDrafts: true, closed: false }]);

  const reader = live.body!.getReader();
  fake.listeners[0]!.next({ type: "welcome" });
  fake.listeners[0]!.next({ type: "message", id: "event-1", tags: ["s1:abc"] });
  const { value } = await reader.read();
  expect(new TextDecoder().decode(value)).toBe("event: change\ndata: event-1\n\n");
  controller.abort();
  expect(fake.listeners[0]!.closed).toBe(true);

  // A reader without a preview gets no stream, and loses the cookie that made its page ask for one.
  const other = await get("/api/sanity/live");
  expect(other.status).toBe(204);
  expect(other.headers.getSetCookie()).toEqual([
    "vuesho-sanity-live=; Path=/; SameSite=Lax; Max-Age=0",
  ]);
  expect(fake.listeners).toHaveLength(1);
});

test("an empty token fails", () => {
  const { client } = fakeSanity();
  expect(() => createSanity({ client, docType: "docs", preview: { token: "" } })).toThrow(
    "`preview.token` of `createSanity()` is empty: give it a token that reads Sanity's drafts, or leave `preview` out.",
  );
});

test("a preview starts for the dataset whose Studio sends its secret, and shows the drafts of each dataset that its token reads", async () => {
  const production = withDrafts(fakeSanity());
  const staging = withDrafts(fakeSanity({ dataset: "staging" }));
  staging.secret = "staging-secret";
  const site = createSite({
    production: createSanity({
      client: production.client,
      docType: "docs",
      preview: { token: TOKEN },
    }).source({ baseDir: "production" }),
    staging: createSanity({
      client: staging.client,
      docType: "docs",
      preview: { token: "staging-token" },
    }).source({ baseDir: "staging" }),
  }).plugins(sanityPlugin());
  const get = serve(site);
  expect((await enable(get, "sanity-preview-secret=unknown")).response.status).toBe(401);

  // The cookie of the Studio of one dataset shows the drafts of that dataset.
  const { response, cookie } = await enable(get, "sanity-preview-secret=staging-secret");
  expect(response.status).toBe(307);
  expect(await titleOf(get, "/staging/install", cookie)).toBe("Install (draft)");
  expect(await titleOf(get, "/production/install", cookie)).toBe("Install");
  const other = await enable(get, `sanity-preview-secret=${production.secret}`);
  expect(await titleOf(get, "/production/install", other.cookie)).toBe("Install (draft)");
  expect(await titleOf(get, "/staging/install", other.cookie)).toBe("Install");

  // The changes of a preview come from the datasets whose drafts it shows.
  const controller = new AbortController();
  const live = await get("/api/sanity/live", {
    headers: { cookie: cookie! },
    signal: controller.signal,
  });
  expect(live.headers.get("content-type")).toBe("text/event-stream");
  expect(staging.listeners).toMatchObject([{ token: "staging-token", includeDrafts: true }]);
  expect(production.listeners).toEqual([]);
  controller.abort();
  expect(staging.listeners[0]!.closed).toBe(true);
});
