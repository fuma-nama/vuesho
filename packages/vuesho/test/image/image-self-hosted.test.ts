import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import sharp from "sharp";
import { expect, onTestFinished, test, vi } from "vitest";
import { toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import { createSite, type Site } from "../../src/site/site";
import { createFetchHandler } from "../../src/server/handler";
import { selfHostedImage } from "../../src/image/self-hosted";
import { recommendedPreset } from "../../src/plugins/preset";
import { build, listen } from "@vuesho/testing/cli";
import { serve } from "@vuesho/testing/serve";
import { writeProject } from "@vuesho/testing/project";

const png = await sharp({
  create: { width: 1000, height: 500, channels: 3, background: "#f00" },
})
  .png()
  .toBuffer();

const imageUrl = (src: string, width: number, quality = 75) =>
  `/_vuesho/image?src=${encodeURIComponent(src)}&width=${width}&quality=${quality}`;

const widthOf = async (response: Response) =>
  (await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width;

/**
 * Serves a site over HTTP at an origin of its own, where the optimizer reads the images of the site: the origin of the
 * request in development, and `site.baseUrl` once deployed, which `create` gets as `origin`.
 */
async function listenSite(create: (origin: string) => Site) {
  let handle: ((request: Request) => Promise<Response>) | undefined;
  const server = createServer(async (incoming, outgoing) => {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (typeof value === "string") headers.set(name, value);
    }

    const response = await handle!(new Request(new URL(incoming.url!, origin), { headers }));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0, "127.0.0.1");
  onTestFinished(() => void server.close());
  await once(server, "listening");

  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  handle = createFetchHandler({ site: create(origin) });
  return Object.assign((path: string, init?: RequestInit) => fetch(new URL(path, origin), init), {
    origin,
  });
}

test("the route of the optimizer resizes an image of the site, which it reads at `site.baseUrl` and keeps", async () => {
  // A built server keeps the images, while development reads them again on each request.
  vi.stubEnv("DEV", false);
  onTestFinished(() => void vi.unstubAllEnvs());
  const reads: (string | null)[] = [];
  const get = await listenSite((origin) =>
    createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    })
      .plugins(recommendedPreset({ search: false }), selfHostedImage(), {
        name: "site:image",
        routes({ createApi }) {
          const image = (headers: Record<string, string>) => (request: Request) => {
            reads.push(request.headers.get("Accept"));
            return new Response(png, { headers: { "Content-Type": "image/png", ...headers } });
          };
          createApi({ path: "/a.png", GET: image({ "Cache-Control": "public, max-age=60" }) });
          createApi({ path: "/by-accept.png", GET: image({ Vary: "Accept" }) });
        },
      })
      .config({ site: { baseUrl: origin } }),
  );
  const response = await get(imageUrl("/a.png", 640));
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("image/png");
  // As `next/image` sends it, with the longer of `minimumCacheTTL` and the `max-age` of the image.
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=14400, must-revalidate");
  expect(await widthOf(response)).toBe(640);
  // The server keeps each width and quality of the image, and reads it again for another one.
  expect(await widthOf(await get(imageUrl("/a.png", 640)))).toBe(640);
  expect(await widthOf(await get(imageUrl("/a.png", 750)))).toBe(750);
  expect(reads).toHaveLength(2);
  // An image whose response varies with `Accept` is kept for the `Accept` it was made with.
  const accepting = (accept: string) => ({ headers: { Accept: accept } });
  await get(imageUrl("/by-accept.png", 640), accepting("image/avif,*/*"));
  await get(imageUrl("/by-accept.png", 640), accepting("image/avif,*/*"));
  await get(imageUrl("/by-accept.png", 640), accepting("image/png"));
  expect(reads.slice(2)).toEqual(["image/avif,*/*", "image/png"]);

  // A width the optimizer doesn't serve, a path with `..`, and a host that `remotePatterns` doesn't name.
  expect((await get(imageUrl("/a.png", 700))).status).toBe(400);
  expect((await get(imageUrl("/x/../a.png", 640))).status).toBe(403);
  expect((await get(imageUrl("https://images.example.com/a.png", 640))).status).toBe(403);
  // The route itself is no image.
  expect((await get(imageUrl("/_vuesho/image", 640))).status).toBe(404);
  expect((await get(imageUrl("/missing.png", 640))).status).toBe(404);

  const data = (await (await get(toSiteDataPath("en"))).json()) as SiteData;
  expect(data.rootProps.image).toMatchObject({
    url: "/_vuesho/image?src={src}&width={width}&quality={quality}",
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  });
});

test("once deployed, the optimizer needs `site.baseUrl`, where it reads the images of the site", async () => {
  vi.stubEnv("DEV", false);
  onTestFinished(() => void vi.unstubAllEnvs());
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  }).plugins(selfHostedImage());
  await expect(serve(site)("/")).rejects.toThrow(
    '`selfHostedImage()` reads the images of the site at its URL once deployed: set `site.baseUrl` in `.config()`, like `site: { baseUrl: "https://docs.example.com" }`.',
  );
});

test("in development, the route reads the image again on each request, so an edited image shows", async () => {
  let color = "#f00";
  // In development, the optimizer reads the image at the origin of the request, the dev server's.
  const get = await listenSite(() =>
    createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    }).plugins(selfHostedImage(), {
      name: "site:image",
      routes({ createApi }) {
        createApi({
          path: "/a.png",
          GET: async () => {
            const image = sharp({
              create: { width: 800, height: 400, channels: 3, background: color },
            });
            return new Response(await image.png().toBuffer(), {
              headers: { "Content-Type": "image/png" },
            });
          },
        });
      },
    }),
  );
  const redOf = async (response: Response) =>
    (await sharp(Buffer.from(await response.arrayBuffer())).stats()).channels[0]!.mean;
  const first = await get(imageUrl("/a.png", 640));
  // As `next/image` in development, which the browser doesn't keep either.
  expect(first.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
  expect(await redOf(first)).toBeGreaterThan(200);
  color = "#00f";
  expect(await redOf(await get(imageUrl("/a.png", 640)))).toBeLessThan(50);
});

test("the route reads an image of the site with a query, like a version", async () => {
  const get = await listenSite(() =>
    createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    }).plugins(selfHostedImage(), {
      name: "site:image",
      routes({ createApi }) {
        createApi({
          path: "/a.png",
          GET: (request) =>
            new URL(request.url).search === "?v=2"
              ? new Response(png, { headers: { "Content-Type": "image/png" } })
              : new Response(null, { status: 404 }),
        });
      },
    }),
  );
  const response = await get(imageUrl("/a.png?v=2", 640));
  expect(response.status).toBe(200);
  expect(await widthOf(response)).toBe(640);
  expect((await get(imageUrl("/x/../a.png?v=2", 640))).status).toBe(403);
});

test("the route reads a remote image that a pattern of `remotePatterns` names, with its qualities", async () => {
  const requested: string[] = [];
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    requested.push(String(input));
    return new Response(png, { headers: { "Content-Type": "image/png" } });
  });
  onTestFinished(() => fetchMock.mockRestore());
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  }).plugins(
    selfHostedImage({
      remotePatterns: [
        { hostname: "images.example.com" },
        { protocol: "https", hostname: "**.cdn.example.com", pathname: "/b/**" },
      ],
      qualities: [50, 75],
    }),
  );
  const get = serve(site);
  expect(await widthOf(await get(imageUrl("https://images.example.com/a.png", 640)))).toBe(640);
  expect((await get(imageUrl("https://eu.cdn.example.com/b/c.png", 640, 50))).status).toBe(200);
  // The pattern takes `https` only, below `/b/`, and a quality that `qualities` doesn't list fails.
  expect((await get(imageUrl("http://eu.cdn.example.com/b/c.png", 640))).status).toBe(403);
  expect((await get(imageUrl("https://eu.cdn.example.com/c.png", 640))).status).toBe(403);
  expect((await get(imageUrl("https://cdn.example.com/b/c.png", 640))).status).toBe(403);
  expect((await get(imageUrl("https://images.example.com/a.png", 640, 80))).status).toBe(400);
  expect(requested).toEqual([
    "https://images.example.com/a.png",
    "https://eu.cdn.example.com/b/c.png",
  ]);
});

test("the route follows a redirect only where `src` could lead: a path of the site, or a host that a pattern names", async () => {
  const requested: string[] = [];
  const { fetch: own } = globalThis;
  let origin = "";
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    // The site itself, and the test's requests of it.
    if (url.startsWith(origin)) return own(input, init);
    requested.push(url);
    if (url === "https://images.example.com/moved.png") {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://elsewhere.example.com/d.png" },
      });
    }
    return new Response(png, { headers: { "Content-Type": "image/png" } });
  });
  onTestFinished(() => fetchMock.mockRestore());
  const redirect = (path: string, location: string) => ({
    path,
    GET: () => new Response(null, { status: 301, headers: { Location: location } }),
  });
  const get = await listenSite(() =>
    createSite({
      files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
    }).plugins(selfHostedImage({ remotePatterns: [{ hostname: "images.example.com" }] }), {
      name: "site:image",
      routes({ createApi }) {
        createApi({
          path: "/a.png",
          GET: () => new Response(png, { headers: { "Content-Type": "image/png" } }),
        });
        createApi(redirect("/moved.png", "/a.png?v=2"));
        createApi(redirect("/old/b.png", "https://images.example.com/b.png"));
        createApi(redirect("/old/c.png", "https://elsewhere.example.com/c.png"));
        createApi(redirect("/loop.png", "/loop.png"));
      },
    }),
  );
  origin = get.origin;
  // Within the site, to a path that `src` couldn't name with its query.
  expect(await widthOf(await get(imageUrl("/moved.png", 640)))).toBe(640);
  // Off the site, to a host that a pattern names, and to one that none names, which the route never requests.
  expect(await widthOf(await get(imageUrl("/old/b.png", 640)))).toBe(640);
  const refused = await get(imageUrl("/old/c.png", 640));
  expect(refused.status).toBe(403);
  expect(await refused.text()).toBe(
    'The image "https://elsewhere.example.com/c.png" is one that no pattern of `remotePatterns` names.',
  );
  // A remote image that redirects to a host that no pattern names.
  expect((await get(imageUrl("https://images.example.com/moved.png", 640))).status).toBe(403);
  expect(requested).toEqual([
    "https://images.example.com/b.png",
    "https://images.example.com/moved.png",
  ]);
  const loop = await get(imageUrl("/loop.png", 640));
  expect(loop.status).toBe(508);
  expect(await loop.text()).toBe('The image "/loop.png" redirects more than 5 times.');
});

test(
  "on a Node.js server, the optimizer resizes a file of `public/`",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject(
      {
        "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
        "vuesho.config.ts": `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { selfHostedImage } from "vuesho/image/self-hosted";

const docs = defineDocs();

export default createSite(docs.toSource())
  .plugins(recommendedPreset(), selfHostedImage())
  .config({ site: { baseUrl: process.env.SITE_URL } });
`,
      },
      undefined,
      ["sharp"],
    );
    await mkdir(path.join(root, "public"));
    await writeFile(path.join(root, "public/a.png"), png);
    // The server reads the image at its own URL, on a port free for it.
    const free = createServer().listen(0);
    await once(free, "listening");
    const port = String((free.address() as AddressInfo).port);
    free.close();
    const url = `http://localhost:${port}`;
    build(root, { SITE_URL: url });
    await listen([path.join(root, ".output/server/index.mjs")], { PORT: port, SITE_URL: url });
    const response = await fetch(new URL(imageUrl("/a.png", 828), url));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(await widthOf(response)).toBe(828);
  },
);
