import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { FrameworkImage, Image } from "../../src/image/image";
import { defineI18n } from "../../src/i18n";
import { toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import type { Plugin } from "../../src/site/plugin";
import { createSite } from "../../src/site/site";
import { cloudflareImage } from "../../src/image/cloudflare";
import { netlifyImage } from "../../src/image/netlify";
import { selfHostedImage } from "../../src/image/self-hosted";
import { vercelImage, type VercelImageOptions } from "../../src/image/vercel";
import { recommendedPreset } from "../../src/plugins/preset";
import { baseTheme } from "../../src/theme";
import MarkdownImage from "../../src/markdown/elements/img";
import { build } from "@vuesho/testing/cli";
import { serve } from "@vuesho/testing/serve";
import { writeProject } from "@vuesho/testing/project";

const markdownSizes = "(max-width: 768px) 100vw, (max-width: 1200px) 70vw, 900px";

/** A layout that renders the images of Markdown, of the UI and of `Image`, each in a `<p>` of its own. */
const Page = defineComponent({
  props: { page: { type: Object, required: true } },
  setup: () => () =>
    h("main", [
      h(
        "p",
        { id: "markdown" },
        h(MarkdownImage, { src: "/docs/a.png", alt: "A", width: 800, height: 400 }),
      ),
      h("p", { id: "priority" }, h(FrameworkImage, { src: "/docs/d.png", priority: true })),
      h("p", { id: "width" }, h(Image, { src: "/docs/b.png", width: 300, height: 200 })),
      h("p", { id: "svg" }, h(Image, { src: "/docs/logo.svg", alt: "Logo" })),
      h("p", { id: "data" }, h(Image, { src: "data:image/png;base64,AAAA", alt: "Data" })),
      h("p", { id: "remote" }, h(Image, { src: "https://cdn.example.com/c.png", width: 400 })),
      h("p", { id: "plain" }, h(Image, { src: "/docs/e.png", unoptimized: true, preload: true })),
      h("p", { id: "quality" }, h(Image, { src: "/docs/f.png", width: 300, quality: 60 })),
    ]),
});

const pageOf = async (plugins: Plugin[], preset?: string, theme = {}) => {
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  }).plugins(plugins);
  const get = serve(site, {
    nitroPreset: preset,
    app: { theme: { extends: baseTheme, layouts: { default: Page }, ...theme } },
  });
  const response = await get("/");
  expect(response.status).toBe(200);
  const html = (await response.text()).replace(/<!--[^>]*-->/g, "");
  const part = (id: string) => new RegExp(`<p id="${id}">(.*?)</p>`).exec(html)?.[1];
  return { get, part };
};

const cdn = [{ protocol: "https" as const, hostname: "cdn.example.com" }];

/** The optimizers of the recommended preset, which list the host of the remote image of `Page`. */
const optimizers = (vercel: VercelImageOptions = {}) => [
  ...recommendedPreset({ search: false, image: false }),
  vercelImage({ remotePatterns: cdn, ...vercel }),
  netlifyImage({ remotePatterns: cdn }),
];

const vercel = (src: string, width: number) =>
  `/_vercel/image?url=${encodeURIComponent(src)}&amp;w=${width}&amp;q=75`;

test("on Vercel, a Markdown image loads lazily, with the widths of its `sizes` and no preload", async () => {
  const { part } = await pageOf(optimizers(), "vercel");
  // `sizes` leaves out the widths below 70% of the smallest screen, 640.
  const widths = [640, 750, 828, 1080, 1200, 1920, 2048, 3840];
  const srcset = widths.map((width) => `${vercel("/docs/a.png", width)} ${width}w`).join(", ");
  const markdown = part("markdown")!;
  expect(markdown).toMatch(/^<img [^>]*>$/);
  expect(markdown).toContain('loading="lazy"');
  expect(markdown).toContain(`sizes="${markdownSizes}" srcset="${srcset}"`);
  expect(markdown).toContain(`src="${vercel("/docs/a.png", 3840)}"`);
  // A width without `sizes` gives the densities 1 and 2, of the widths the optimizer serves.
  expect(part("width")).toBe(
    `<img loading="lazy" width="300" height="200" srcset="${vercel("/docs/b.png", 384)} 1x, ${vercel("/docs/b.png", 640)} 2x" src="${vercel("/docs/b.png", 640)}">`,
  );
});

test("an image with `priority`, or `preload`, loads at once with a preload link", async () => {
  const { part } = await pageOf(optimizers(), "vercel");
  const srcset = [640, 750, 828, 1080, 1200, 1920, 2048, 3840]
    .map((width) => `${vercel("/docs/d.png", width)} ${width}w`)
    .join(", ");
  expect(part("priority")).toBe(
    `<link rel="preload" as="image" imagesrcset="${srcset}" imagesizes="100vw" fetchpriority="high">` +
      `<img fetchpriority="high" loading="eager" sizes="100vw" srcset="${srcset}" src="${vercel("/docs/d.png", 3840)}">`,
  );
  // An image without optimization preloads its own URL.
  expect(part("plain")).toBe(
    '<link rel="preload" as="image" href="/docs/e.png"><img loading="eager" src="/docs/e.png">',
  );
});

test("an SVG image and an image in a `data:` URL stay as they are, while a remote image goes to the optimizer", async () => {
  const { part } = await pageOf(optimizers(), "vercel");
  expect(part("svg")).toBe('<img loading="lazy" alt="Logo" src="/docs/logo.svg">');
  expect(part("data")).toBe('<img loading="lazy" alt="Data" src="data:image/png;base64,AAAA">');
  // Vercel fetches it only from a host that the config of the build lists, from `remotePatterns` of `vercelImage()`.
  expect(part("remote")).toContain(`src="${vercel("https://cdn.example.com/c.png", 828)}"`);
});

test("each optimizer of the recommended preset optimizes on its platform only, and none in development or on Node.js", async () => {
  const netlify = await pageOf(optimizers(), "netlify");
  expect(netlify.part("width")).toContain(
    `src="/.netlify/images?url=${encodeURIComponent("/docs/b.png")}&amp;w=600&amp;q=75"`,
  );
  for (const preset of ["nitro-dev", "vercel-dev", "node-server", undefined]) {
    const { part, get } = await pageOf(optimizers(), preset);
    expect(part("width"), preset).toBe(
      '<img loading="lazy" width="300" height="200" src="/docs/b.png">',
    );
    const data = (await (await get(toSiteDataPath("en"))).json()) as SiteData;
    expect(data.rootProps.image, preset).toBeUndefined();
  }
});

test("on Cloudflare, `cloudflareImage()` gives the image the path of the transformations of the zone", async () => {
  const { part } = await pageOf(
    [...recommendedPreset({ search: false, image: false }), cloudflareImage({ fit: "scale-down" })],
    "cloudflare-module",
  );
  expect(part("width")).toBe(
    '<img loading="lazy" width="300" height="200" srcset="/cdn-cgi/image/width=384,quality=75,format=auto,fit=scale-down/docs/b.png 1x, /cdn-cgi/image/width=640,quality=75,format=auto,fit=scale-down/docs/b.png 2x" src="/cdn-cgi/image/width=640,quality=75,format=auto,fit=scale-down/docs/b.png">',
  );
});

test("an image takes the quality that the optimizer serves closest to its own, or to 75", async () => {
  const { part } = await pageOf(optimizers({ qualities: [50, 90] }), "vercel");
  expect(part("quality")).toContain("/_vercel/image?url=%2Fdocs%2Ff.png&amp;w=384&amp;q=50 1x");
  expect(part("width")).toContain("/_vercel/image?url=%2Fdocs%2Fb.png&amp;w=384&amp;q=90 1x");
});

test("the slot `image` replaces the images of the UI, with their props", async () => {
  const Custom = defineComponent({
    inheritAttrs: false,
    props: { src: String, preload: Boolean },
    setup: (props) => () =>
      h("figure", { "data-src": props.src, "data-preload": props.preload || undefined }),
  });
  const { part } = await pageOf(optimizers(), "vercel", {
    slots: { image: Custom },
  });
  expect(part("markdown")).toBe('<figure data-src="/docs/a.png"></figure>');
  // The UI's `priority` reaches the slot as `preload`, the name of `Image`.
  expect(part("priority")).toBe('<figure data-src="/docs/d.png" data-preload="true"></figure>');
  // `Image` itself stays the image of the optimizer.
  expect(part("width")).toContain("/_vercel/image");
});

test("a page that the build generates fails it with a remote image that the optimizer refuses, while one rendered on demand doesn't", async () => {
  const files = [{ type: "page" as const, path: "index.md", data: { title: "Home" } }];
  const Remote = defineComponent({
    props: { page: { type: Object, required: true } },
    setup: () => () =>
      h("main", [
        h(Image, { src: "https://cdn.example.com/c.png", width: 400 }),
        h(Image, { src: "https://img.example.org/d.png", width: 400 }),
        // An image that doesn't go to the optimizer needs no pattern.
        h(Image, { src: "https://other.example.net/e.png", unoptimized: true }),
      ]),
  });
  const options = {
    nitroPreset: "vercel",
    app: { theme: { extends: baseTheme, layouts: { default: Remote } } },
  };
  const unlisted = serve(
    createSite({ files }).plugins(recommendedPreset({ search: false })),
    options,
  );
  await expect(unlisted.build()).rejects.toThrow(
    'The page "/" fails the build:\n- The remote image "https://cdn.example.com/c.png" is one that no pattern of `remotePatterns` of the image optimizer names: add a pattern of its host, like `{ protocol: "https", hostname: "cdn.example.com" }`',
  );
  await expect(unlisted.build()).rejects.toThrow(
    '\n- The remote image "https://img.example.org/d.png"',
  );
  // A server renders the page as the build does, as in development.
  await expect(unlisted("/")).rejects.toThrow('The page "/" fails the build');

  const listed = createSite({ files }).plugins(
    recommendedPreset({ search: false, image: false }),
    vercelImage({ remotePatterns: [...cdn, { hostname: "**.example.org", pathname: "/d.png" }] }),
  );
  expect((await serve(listed, options)("/")).status).toBe(200);

  // With `localPatterns`, an image of the site is checked too.
  const local = createSite({ files }).plugins(
    recommendedPreset({ search: false, image: false }),
    vercelImage({ remotePatterns: [{ hostname: "**" }], localPatterns: [{ pathname: "/img/**" }] }),
  );
  const Local = defineComponent({
    props: { page: { type: Object, required: true } },
    setup: () => () => h(Image, { src: "/docs/a.png", width: 400 }),
  });
  await expect(
    serve(local, {
      ...options,
      app: { theme: { extends: baseTheme, layouts: { default: Local } } },
    })("/"),
  ).rejects.toThrow(
    '- The image "/docs/a.png" is one that no pattern of `localPatterns` of the image optimizer names: add a pattern of its path, like `{ pathname: "/docs/**" }`',
  );

  // Content that changes after the build can't be checked by it.
  const dynamic = createSite({ files: () => files, staleTime: 60_000 }).plugins(
    recommendedPreset({ search: false }),
  );
  expect((await serve(dynamic, options)("/")).status).toBe(200);
});

test("a later optimizer wins over the one of the preset, of the same name or another", async () => {
  const files = [{ type: "page" as const, path: "index.md", data: { title: "Home" } }];
  const imageOf = async (site: Parameters<typeof serve>[0]) => {
    const data: SiteData = await (
      await serve(site, { nitroPreset: "vercel" })(toSiteDataPath("en"))
    ).json();
    return (data.rootProps as { image?: { url: string } }).image;
  };
  // The one of the preset, and one of the same name listed after it, which both run.
  const twice = createSite({ files }).plugins(
    recommendedPreset({ search: false }),
    vercelImage({ remotePatterns: [{ hostname: "cdn.example.com" }] }),
  );
  expect((await imageOf(twice))?.url).toContain("/_vercel/image");
  const own: Plugin = {
    name: "acme-image",
    rootProps: () => ({
      image: { url: "https://acme.example/{src}?w={width}", deviceSizes: [640] },
    }),
  };
  const site = createSite({ files }).plugins(recommendedPreset({ search: false }), own);
  expect((await imageOf(site))?.url).toBe("https://acme.example/{src}?w={width}");
  // The later optimizer is whole, with none of the options of the one before it.
  const replaced = createSite({ files }).plugins(
    recommendedPreset({ search: false, image: false }),
    vercelImage({ localPatterns: [{ pathname: "/a.png" }], dangerouslyAllowSVG: true }),
    selfHostedImage(),
  );
  const image = await imageOf(replaced);
  expect(image?.url).toContain("/_vuesho/image");
  expect(image).not.toHaveProperty("localPatterns");
  expect(image).not.toHaveProperty("dangerouslyAllowSVG");
});

test("with `trailingSlash`, a relative `src` resolves from the URL of the page, which ends with a slash", async () => {
  // The build gives the app `trailingSlash` of the Vite plugin as this constant.
  vi.stubEnv("VUESHO_TRAILING_SLASH", "true");
  onTestFinished(() => void vi.unstubAllEnvs());
  const Relative = defineComponent({
    props: { page: { type: Object, required: true } },
    setup: () => () => h("main", h(Image, { src: "./shot.png", unoptimized: true })),
  });
  const site = createSite({
    files: [{ type: "page", path: "guide/install.md", data: { title: "Install" } }],
  });
  const get = serve(site, {
    trailingSlash: true,
    app: { theme: { extends: baseTheme, layouts: { default: Relative } } },
  });
  expect(await (await get("/guide/install/")).text()).toContain(
    '<img loading="lazy" src="/guide/install/shot.png">',
  );
});

test('with `trailingSlash` and `hideLocale: "always"`, a relative `src` resolves from the URL, which has no language', async () => {
  vi.stubEnv("VUESHO_TRAILING_SLASH", "true");
  onTestFinished(() => void vi.unstubAllEnvs());
  const Relative = defineComponent({
    props: { page: { type: Object, required: true } },
    setup: () => () => h("main", h(Image, { src: "./shot.png", unoptimized: true })),
  });
  const i18n = defineI18n({ languages: ["en", "cn"], defaultLanguage: "en", hideLocale: "always" });
  const site = createSite(
    { files: [{ type: "page", path: "guide/install.md", data: { title: "Install" } }] },
    { i18n },
  );
  const get = serve(site, {
    trailingSlash: true,
    app: { theme: { extends: baseTheme, layouts: { default: Relative } } },
  });
  expect(await (await get("/guide/install/")).text()).toContain(
    '<img loading="lazy" src="/guide/install/shot.png">',
  );
});

test("outside an app, like in `getBodyHtml()`, `Image` renders a plain `<img>`", async () => {
  const html = await renderToString(
    createSSRApp(() => h(Image, { src: "/a.png", width: "120", alt: "A" })),
  );
  expect(html).toBe('<img loading="lazy" alt="A" width="120" src="/a.png">');
});

test(
  "a build for Vercel writes the options of the optimizer, like the hosts of remote images, into the config of its output, under the site's own",
  { timeout: 120_000 },
  async () => {
    const root = await writeProject({
      "content/index.md": "---\ntitle: Home\n---\n\nHome.\n",
      "src/pages/photo.vue": `<script setup lang="ts">
import { Image } from "vuesho/client";
</script>

<template><Image src="/a.png" :width="300" alt="A" /></template>
`,
      "vuesho.config.ts": `import { createSite, recommendedPreset, vercelImage } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(
  recommendedPreset({ image: false }),
  vercelImage({
    minimumCacheTTL: 60,
    formats: ["image/webp"],
    remotePatterns: [{ protocol: "https", hostname: "cdn.example.com" }],
    localPatterns: [{ pathname: "/a.png" }],
    contentDispositionType: "attachment",
  }),
);
`,
      "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho()],
  nitro: { preset: "vercel-static", vercel: { config: { images: { formats: ["image/avif"] } } } },
});
`,
    });
    build(root);
    const output = path.join(root, ".vercel/output");
    const { images } = JSON.parse(readFileSync(path.join(output, "config.json"), "utf8"));
    // The site's list replaces the plugin's.
    expect(images).toEqual({
      sizes: [16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840],
      domains: [],
      // Vercel's config takes regular expressions, as Next.js writes them.
      remotePatterns: [
        { protocol: "https", hostname: "^cdn\\.example\\.com$", pathname: "^(?:/[^?#]*)?$" },
      ],
      localPatterns: [{ pathname: "^/a\\.png$" }],
      contentDispositionType: "attachment",
      minimumCacheTTL: 60,
      formats: ["image/avif"],
    });
    // The page was generated with the preset of the build, which is static, so as `photo.html`.
    const html = readFileSync(path.join(output, "static/photo.html"), "utf8");
    expect(html).toContain(`srcset="${vercel("/a.png", 384)} 1x, ${vercel("/a.png", 640)} 2x"`);
  },
);
