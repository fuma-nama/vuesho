import { expect, test } from "vitest";
import { createSite } from "vuesho/config";
import { fetchContent, serve, type Served as Get } from "@vuesho/testing/serve";
import { createSanity, sanityPlugin } from "../src";
import { LIVE_DATA, LIVE_ROUTE } from "../src/live";
import { fakeSanity, type FakeSanity } from "./fixtures/sanity";

function siteOf(options: { fake?: FakeSanity; staleTime?: number } = {}) {
  const { fake = fakeSanity(), staleTime } = options;
  const sanity = createSanity({ client: fake.client, docType: "docs", live: true });
  const site = createSite(sanity.source({ staleTime })).plugins(sanityPlugin());
  return { fake, get: serve(site) };
}

async function titleOf(get: Get, path: string) {
  return (await fetchContent(get, path)).pageData.title;
}

/** The headers of a post of the page of a reader: the browser tells that it comes from the site. */
const FROM_SITE = { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" };

/** Posts an event of the Live Content API, as the page of a reader does. */
const post = (get: Get, body: unknown, headers: HeadersInit = FROM_SITE) =>
  get(LIVE_ROUTE, { method: "POST", headers, body: JSON.stringify(body) });

/** Publishes a new title of the install page, as an editor does in the Studio. */
function publish(fake: FakeSanity, title: string) {
  fake.docs[1] = { ...fake.docs[1], _updatedAt: new Date().toISOString(), title };
}

test("the pages of a site with `live` get the stream of the Live Content API of Sanity, which the browser follows itself", async () => {
  const { get } = siteOf();
  const response = await get(LIVE_DATA);
  expect(await response.json()).toEqual({
    events: ["https://abc123.api.sanity.io/v2025-02-19/data/live/events/production"],
  });
  // The pages of a preview follow the drafts through the server, and the published pages don't.
  expect((await get(LIVE_ROUTE)).status).toBe(405);
});

test("a publish reaches the page of a reader: its event reads the documents again, then the page loads again", async () => {
  const { fake, get } = siteOf({ staleTime: 3_600_000 });
  expect(await titleOf(get, "/install")).toBe("Install");

  publish(fake, "Installing");
  // The server keeps the files of the source for `staleTime`.
  expect(await titleOf(get, "/install")).toBe("Install");
  const response = await post(get, { tags: ["s1:doc-install"] });
  expect(response.status).toBe(200);
  expect(await titleOf(get, "/install")).toBe("Installing");
  // The CDN of Sanity answers no copy that the change made stale, without an event that a page gives.
  expect(fake.queries.length).toBeGreaterThan(0);
  for (const query of fake.queries) {
    expect(query).toMatchObject({ cacheMode: "noStale" });
    expect(query).not.toHaveProperty("lastLiveEventId");
  }
});

test("only a page of the site posts an event, as JSON, which a page of another site can't send without a preflight", async () => {
  const { fake, get } = siteOf({ staleTime: 3_600_000 });
  await titleOf(get, "/install");
  const before = fake.calls.list;
  const event = { tags: ["s1:doc-install"] };
  const json = { "Content-Type": "application/json" };

  for (const headers of [
    { ...json, "Sec-Fetch-Site": "cross-site" },
    { ...json, "Sec-Fetch-Site": "same-site" },
    // A browser without `Sec-Fetch-Site` names the origin of the page.
    { ...json, Origin: "https://evil.example" },
    { ...json, Origin: "null" },
    json,
  ]) {
    expect((await post(get, event, headers)).status, JSON.stringify(headers)).toBe(403);
  }
  // The bodies that a form or `fetch()` of another site sends without a preflight.
  for (const type of ["text/plain", "application/x-www-form-urlencoded"]) {
    const headers = { "Content-Type": type, "Sec-Fetch-Site": "same-origin" };
    expect((await post(get, event, headers)).status, type).toBe(400);
  }
  expect(fake.calls.list).toBe(before);

  // A browser without `Sec-Fetch-Site`, on a page of the site, whose next load reads the documents.
  expect((await post(get, event, { ...json, Origin: "http://localhost" })).status).toBe(200);
  await titleOf(get, "/install");
  expect(fake.calls.list).toBe(before + 1);
});

test("an event without tags, or whose tags match none of the documents of the site, reads nothing", async () => {
  const { fake, get } = siteOf({ staleTime: 3_600_000 });
  await titleOf(get, "/install");
  const before = fake.calls.list;

  // An edit of a document of another type.
  expect((await post(get, { tags: ["s1:doc-settings"] })).status).toBe(204);
  // A `restart` loads the page without a post, so a body without tags is no event.
  for (const body of [{ tags: [] }, null, {}, { tags: "s1:docs" }, { tags: [4] }]) {
    expect((await post(get, body)).status, JSON.stringify(body)).toBe(400);
  }
  expect(fake.calls.list).toBe(before);
});

test("the posts of one event by every reader on a page read the documents once, when the pages load again", async () => {
  const { fake, get } = siteOf({ staleTime: 3_600_000 });
  await titleOf(get, "/install");
  const before = fake.calls.list;

  publish(fake, "Installing");
  const responses = await Promise.all(
    Array.from({ length: 5 }, () => post(get, { tags: ["s1:doc-install"] })),
  );
  expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
  expect(fake.calls.list).toBe(before);
  await Promise.all(Array.from({ length: 5 }, () => titleOf(get, "/install")));
  expect(fake.calls.list).toBe(before + 1);
});

test("an event reads only the source of the documents again", async () => {
  const fake = fakeSanity();
  const sanity = createSanity({ client: fake.client, docType: "docs", live: true });
  let notes = 0;
  const site = createSite({
    docs: sanity.source({ staleTime: 3_600_000 }),
    notes: {
      baseDir: "notes",
      files: () => {
        notes++;
        return [{ type: "page", path: "index.md", data: { title: "Notes" } }];
      },
      staleTime: 3_600_000,
    },
  }).plugins(sanityPlugin());
  const get = serve(site);
  await get("/install");
  const read = notes;

  publish(fake, "Installing");
  expect((await post(get, { tags: ["s1:doc-install"] })).status).toBe(200);
  expect(await titleOf(get, "/install")).toBe("Installing");
  expect(notes).toBe(read);
});

test("the pages follow the stream of every dataset with `live`, and an event reads again only the sources of its dataset", async () => {
  const [production, staging] = [fakeSanity(), fakeSanity({ dataset: "staging" })];
  const site = createSite({
    production: createSanity({ client: production.client, docType: "docs", live: true }).source({
      baseDir: "production",
      staleTime: 3_600_000,
    }),
    staging: createSanity({ client: staging.client, docType: "docs", live: true }).source({
      baseDir: "staging",
      staleTime: 3_600_000,
    }),
  }).plugins(sanityPlugin());
  const get = serve(site);
  expect(await (await get(LIVE_DATA)).json()).toEqual({
    events: [
      "https://abc123.api.sanity.io/v2025-02-19/data/live/events/production",
      "https://abc123.api.sanity.io/v2025-02-19/data/live/events/staging",
    ],
  });
  expect(await titleOf(get, "/staging/install")).toBe("Install");
  const before = { production: production.calls.list, staging: staging.calls.list };

  publish(staging, "Installing");
  expect((await post(get, { tags: ["staging:doc-install"] })).status).toBe(200);
  expect(await titleOf(get, "/staging/install")).toBe("Installing");
  expect(await titleOf(get, "/production/install")).toBe("Install");
  expect(staging.calls.list).toBe(before.staging + 1);
  expect(production.calls.list).toBe(before.production);
});

test("a dataset with `live` and no published document follows its stream, whose first publish reads the source again", async () => {
  const fake = fakeSanity();
  const [, install] = fake.docs;
  fake.docs = [];
  const { get } = siteOf({ fake, staleTime: 3_600_000 });
  expect((await get("/install")).status).toBe(404);
  expect(await (await get(LIVE_DATA)).json()).toEqual({
    events: ["https://abc123.api.sanity.io/v2025-02-19/data/live/events/production"],
  });
  fake.docs = [install!];
  // The sync tag of the type of the documents, which the query of an empty dataset reads too.
  expect((await post(get, { tags: ["s1:docs"] })).status).toBe(200);
  expect(await titleOf(get, "/install")).toBe("Install");
});
