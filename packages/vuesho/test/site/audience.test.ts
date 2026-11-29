import { existsSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import { getSiteContext } from "../../src/site/context";
import { AUDIENCES } from "../../src/site/content";
import { createSite } from "../../src/site/site";
import type { Plugin } from "../../src/site/plugin";
import type { SourceFile } from "../../src/site/types";
import { build, listFiles, listen } from "@vuesho/testing/cli";
import { serve } from "@vuesho/testing/serve";
import { createProject } from "@vuesho/testing/project";

const page = (path: string, title: string): SourceFile => ({
  type: "page",
  path,
  data: { title },
});
const files = [page("index.md", "Home"), page("internal/team.md", "Team")];
const STAFF = { headers: { cookie: "role=staff" } };

/**
 * A site whose team page only the staff reads, as the access control of Fumadocs builds a source per user. `reads` and
 * `audiences` record each read of the files, and the audience of each request.
 */
function staffSite(
  reads: (string | undefined)[] = [],
  audiences: (string | undefined)[] = [],
  ...plugins: Plugin[]
) {
  return createSite({
    files: ({ audience }) => {
      reads.push(audience);
      return audience === "staff"
        ? files
        : files.filter((file) => !file.path.startsWith("internal/"));
    },
    audience: {
      cookies: ["role"],
      get(request) {
        const audience = /(?:^|;\s*)role=([^;]*)/.exec(request.headers.get("cookie") ?? "")?.[1];
        audiences.push(audience);
        return audience;
      },
    },
  }).plugins(
    {
      name: "site:pages",
      routes({ createApi }) {
        createApi({
          path: "/api/pages",
          GET: () =>
            Response.json({
              pages: this.getPages().map((each) => each.url),
              loader: this.getLoader()
                .getPages()
                .map((each) => each.url),
              render: this.getPageRender("/"),
            }),
        });
      },
    },
    plugins,
  );
}

/** The URLs of the pages of the page tree that the browser receives. */
function treeUrls(data: SiteData): string[] {
  const walk = (node: { type?: string; url?: string; children?: unknown[] }): string[] => [
    ...(node.type === "page" && node.url ? [node.url] : []),
    ...(node.children ?? []).flatMap((child) => walk(child as never)),
  ];
  return walk(data.tree.data as never);
}

test("a source with `audience` gives each request the content of its audience: its pages, the loader and the page tree", async () => {
  const get = serve(staffSite());
  const anyone = await (await get("/api/pages")).json();
  expect(anyone).toEqual({ pages: ["/"], loader: ["/"], render: "dynamic" });
  expect((await get("/internal/team")).status).toBe(404);
  expect(treeUrls(await (await get(toSiteDataPath("en"))).json())).toEqual(["/"]);

  const staff = await (await get("/api/pages", STAFF)).json();
  expect(staff.pages).toEqual(["/", "/internal/team"]);
  expect(staff.loader).toEqual(["/", "/internal/team"]);
  expect((await get("/internal/team", STAFF)).status).toBe(200);
  expect((await get(toPageDataPath("/internal/team"), STAFF)).status).toBe(200);
  expect(treeUrls(await (await get(toSiteDataPath("en"), STAFF)).json())).toEqual([
    "/",
    "/internal/team",
  ]);
});

test("a request with a cookie of `audience` gets a private response, even when `get` gives no audience, and one without it the shared copy", async () => {
  const site = staffSite([], [], {
    name: "site:cached",
    routes({ createApi }) {
      createApi({
        path: "/api/cached",
        GET: () => new Response("", { headers: { "Cache-Control": "public, max-age=60" } }),
      });
    },
  });
  const get = serve(site);
  for (const path of [
    "/",
    "/internal/team",
    toPageDataPath("/"),
    toSiteDataPath("en"),
    "/api/pages",
  ]) {
    expect((await get(path, STAFF)).headers.get("cache-control"), path).toBe("private");
    expect((await get(path)).headers.get("cache-control"), path).toBeNull();
  }
  // A response that sets its own `Cache-Control` keeps it.
  expect((await get("/api/cached", STAFF)).headers.get("cache-control")).toBe("public, max-age=60");

  // A session that gives no audience, until its reader becomes staff with the same cookie.
  const mixed = serve(
    createSite({
      docs: { files: () => [page("guide.md", "Guide")], staleTime: 60_000 },
      team: {
        baseDir: "team",
        files: ({ audience }) => (audience === "staff" ? [page("index.md", "Team")] : []),
        audience: { cookies: ["session"], get: () => undefined },
      },
    }),
  );
  const session = { headers: { cookie: "theme=dark; session=reader" } };
  for (const path of ["/guide", toPageDataPath("/guide")]) {
    expect((await mixed(path, session)).headers.get("cache-control"), path).toBe("private");
    const shared = await mixed(path);
    expect(shared.headers.get("cache-control"), path).toBe("public, s-maxage=60");
    // A cache keys its copy by the cookies of the request, so it never gives it to a reader with an audience.
    expect(shared.headers.get("vary"), path).toBe("Cookie");
  }
});

test("a reader's audience comes from the cookies of `audience` on each request, so the server sets no cookie of its own", async () => {
  const site = staffSite([], [], {
    name: "site:session",
    routes({ createApi }) {
      createApi({
        path: "/api/login",
        GET: () => new Response(null, { headers: { "Set-Cookie": "role=staff; Path=/" } }),
      });
      createApi({
        path: "/api/logout",
        GET: () => new Response(null, { headers: { "Set-Cookie": "role=; Path=/; Max-Age=0" } }),
      });
    },
  });
  const get = serve(site);
  const cookies = (response: Response) => response.headers.getSetCookie();

  // The next request after the sign-in carries the cookie of the audience alone, and gets the pages of its audience.
  expect(cookies(await get("/api/login"))).toEqual(["role=staff; Path=/"]);
  const team = await get("/internal/team", STAFF);
  expect(team.status).toBe(200);
  expect(cookies(team)).toEqual([]);
  expect(cookies(await get("/", { headers: { cookie: "theme=dark; role=staff" } }))).toEqual([]);
  expect(cookies(await get("/api/logout", STAFF))).toEqual(["role=; Path=/; Max-Age=0"]);
  expect((await get("/internal/team")).status).toBe(404);
});

test("a request without the cookies of `audience` has no audience, whatever `get` would read, as a CDN gives it the copies of every reader", async () => {
  const audiences: string[] = [];
  const get = serve(
    createSite({
      files: ({ audience }) =>
        audience === "staff" ? files : files.filter((file) => !file.path.startsWith("internal/")),
      audience: {
        cookies: ["role", "__Secure-role"],
        get: (request) => (audiences.push(request.headers.get("cookie") ?? ""), "staff"),
      },
    }),
  );
  expect((await get("/internal/team")).status).toBe(404);
  expect((await get("/internal/team", { headers: { cookie: "session=staff" } })).status).toBe(404);
  expect(audiences).toEqual([]);
  // Any of the cookies lets `get` read the request, with every cookie it carries.
  expect((await get("/internal/team", STAFF)).status).toBe(200);
  const secure = { headers: { cookie: "session=1; __Secure-role=staff" } };
  expect((await get("/internal/team", secure)).status).toBe(200);
  expect(audiences).toEqual(["role=staff", "session=1; __Secure-role=staff"]);
});

test("the audience is read once per request, the server keeps those it read last, and `revalidateLoader()` reads no audience now", async () => {
  const reads: (string | undefined)[] = [];
  const audiences: (string | undefined)[] = [];
  const get = serve(
    staffSite(reads, audiences, {
      name: "site:refresh",
      routes({ createApi }) {
        createApi({
          path: "/api/refresh",
          POST: async () => (await this.revalidateLoader(), new Response()),
        });
      },
    }),
  );
  await get("/", STAFF);
  await get("/internal/team", STAFF);
  expect(audiences).toEqual(["staff", "staff"]);
  // The site starts with the content of no audience, and reads the staff's on its first request.
  expect(reads).toEqual([undefined, "staff"]);
  // The content of the staff is read again only after it left among the audiences the server keeps.
  for (let i = 0; i < AUDIENCES; i++) await get("/", { headers: { cookie: `role=other-${i}` } });
  await get("/", STAFF);
  expect(reads.filter((audience) => audience === "staff")).toHaveLength(2);
  reads.length = 0;
  await get("/api/refresh", { method: "POST" });
  expect(reads).toEqual([undefined]);
  await get("/", STAFF);
  expect(reads).toEqual([undefined, "staff"]);
});

test("the build generates no page of a site with an audience, since the page tree and the search of every page follow the reader", async () => {
  const site = createSite({
    docs: { files: [page("guide.md", "Guide")] },
    team: {
      baseDir: "team",
      files: ({ audience }) => (audience === "staff" ? [page("index.md", "Team")] : []),
      audience: { cookies: ["role"], get: () => "staff" },
    },
  });
  const get = serve(site, {
    html: (_, { ctx, url }) => `${url}: ${ctx.getPages().length} pages`,
  });
  const { paths, files } = await get.build();
  expect(paths).not.toContain("/guide");
  expect([...files.keys()].filter((file) => file.endsWith(".html"))).toEqual(["/404.html"]);
  expect(getSiteContext().getPageRender("/guide")).toBe("dynamic");
  expect(getSiteContext().getContentRender("docs")).toBe("dynamic");

  expect(await (await get("/guide")).text()).toContain("/guide: 1 pages");
  const staff = await get("/guide", STAFF);
  expect(staff.headers.get("cache-control")).toBe("private");
  expect(await staff.text()).toContain("/guide: 2 pages");
});

test("a static output fails on a source with `audience`", async () => {
  await expect(serve(staffSite(), { static: true }).build()).rejects.toThrow(
    "- The source has an `audience`, so its files depend on each request, which a static output never receives: leave out its `audience`, or the option that gives it one, or give the site a server.",
  );
});

describe("a built site whose source gives the staff its own pages", () => {
  const SECRET = "Only for the team";
  let root: string;
  beforeAll(async () => {
    root = await createProject({
      "content/index.md": "---\ntitle: Home\n---\n\nWelcome.\n",
      "content/internal/team.md": `---\ntitle: Team\n---\n\n${SECRET}.\n`,
      // A custom page lists the pages of the page tree of its reader.
      "src/pages/about.vue": `<script setup lang="ts">
import { computed } from "vue";
import { definePage, usePageTree } from "vuesho/client";
import { flattenTree } from "vuesho/page-tree";

definePage({ data: { title: "About" } });
const tree = usePageTree();
const urls = computed(() => flattenTree(tree.value.children).map((page) => page.url).join(" "));
</script>

<template>
  <main>Pages: {{ urls }}</main>
</template>
`,
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();
const { files } = docs.toSource();

export default createSite({
  files: ({ audience }) =>
    files.filter((file) => audience === "staff" || !file.path.startsWith("internal/")),
  audience: {
    cookies: ["role"],
    get: (request) => (request.headers.get("cookie")?.includes("role=staff") ? "staff" : undefined),
  },
});
`,
    });
    build(root);
  }, 120_000);
  afterAll(() => rm(root, { recursive: true, force: true }));

  test("the server renders every page for its reader, and a page of the staff, with its module, for the staff only", async () => {
    const output = path.join(root, ".output/public");
    // A host would serve them before the server, to the staff too.
    expect(existsSync(path.join(output, "about/index.html"))).toBe(false);
    expect(existsSync(path.join(output, "index.html"))).toBe(false);
    // The pages render on demand, so the chunk of each moved into the server.
    expect(listFiles(path.join(output, "_vuesho/m"))).toEqual([]);
    for (const file of listFiles(output)) {
      expect(readFileSync(file, "utf8"), file).not.toContain(SECRET);
    }

    const url = await listen([path.join(output, "../server/index.mjs")]);
    const get = (pathname: string, init?: RequestInit) => fetch(new URL(pathname, url), init);
    // The staff carries the cookie of its audience alone, and no cookie of Vuesho.
    const staff = { headers: { cookie: "role=staff" } };
    // A reader without an audience gets the page with its page tree, and the staff its own.
    const about = await get("/about");
    expect(about.headers.get("cache-control")).toBeNull();
    expect(await about.text()).toContain("Pages: /</main>");
    const staffAbout = await get("/about", staff);
    expect(staffAbout.headers.get("cache-control")).toBe("private");
    expect(staffAbout.headers.get("set-cookie")).toBeNull();
    expect(await staffAbout.text()).toContain("Pages: / /internal/team</main>");
    expect((await get(toPageDataPath("/about"))).status).toBe(200);
    expect((await get("/")).headers.get("cache-control")).toBeNull();
    expect((await get("/internal/team")).status).toBe(404);
    const team = await get("/internal/team", staff);
    expect(team.status).toBe(200);
    expect(team.headers.get("cache-control")).toBe("private");
    expect(await team.text()).toContain(SECRET);
    const data = await (await get(toPageDataPath("/internal/team"), staff)).json();
    const module = (data as { body: { module: string } }).body.module;
    expect(module).toMatch(/^\/_vuesho\/p-/);
    expect(await (await get(module, staff)).text()).toContain(SECRET);
    expect((await get(module)).status).toBe(404);
    const tree = await (await get(toSiteDataPath("en"))).json();
    expect(treeUrls(tree)).toEqual(["/"]);
  });
});
