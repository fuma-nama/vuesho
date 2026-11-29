---
title: Images
description: Add images to a page, with their sizes, placeholders and optimization.
---

Images load lazily, and Vuesho reads their width and height when the site builds, so the layout doesn't shift while they load. On a host with an image optimizer, the browser gets each image at the width the screen needs.

## Image Paths

An image path takes one of three forms:

```md title="content/guide.md"
<!-- A file next to the page, bundled with it -->

![The editor](./editor.png)

<!-- A file in `public/`, with the base path added -->

![The logo](/logo.png)

<!-- A remote image -->

![A photo](https://images.example.com/photo.jpg)
```

![A page of the docs](/screenshots/light.png)

The same paths work in an `<img>` tag and in [`<ImageZoom>`](/markdown/components#image-zoom).

### Image Component

In a custom page or a component, [`Image`](/client-api#image) from `vuesho/client` renders an image with the same lazy loading, placeholders and optimization:

```vue title="src/pages/index.vue"
<script setup lang="ts">
import { Image, addBasePath } from "vuesho/client";
</script>

<template>
  <Image :src="addBasePath('/hero.png')" :width="1200" :height="630" alt="The editor" preload />
</template>
```

To replace the component that renders every image, including Markdown images and `ImageZoom`, fill the `image` [slot](/theme#slots).

## Image Sizes

The build reads the width and height of each local and remote image, except SVG images. Configure this with `markdown.imageSize`, or turn it off with `imageSize: false`:

```ts title="vuesho.config.ts"
createSite(docs.toSource()).config({
  markdown: {
    // Skip remote images, and leave an image without a size when its file can't be read
    imageSize: { external: false, onError: "ignore" },
  },
});
```

<auto-type-table name="ImageSizeOptions" type='Exclude<NonNullable<import("vuesho/markdown").MarkdownOptions["imageSize"]>, false>' />

<Callout type="warn" title="Missing Images">
  The build fails at the line of an image whose file doesn't exist, or whose request fails. `vuesho dev` shows the error when you open the page.
</Callout>

## Placeholders

With `imagePlaceholder: "blur"`, a blurred copy of each image shows until the image loads. The build creates the copies with [sharp](https://sharp.pixelplumbing.com):

```npm
npm i -D sharp
```

```ts title="vuesho.config.ts"
createSite(docs.toSource()).config({
  markdown: { imagePlaceholder: "blur" },
});
```

Placeholders work for JPEG, PNG, WebP and AVIF files next to the page or in `public/`, unless they're animated. Remote images, and images in a [dynamic source](/dynamic-rendering), have none.

## Optimization

An image optimizer resizes each image to the widths that screens need, and serves it in a format like WebP. `vuesho dev` serves the original files, while a deployed site uses its host's optimizer:

<Tabs :items="['Vercel', 'Netlify', 'Cloudflare', 'Node.js', 'Static host']">
<Tab value="Vercel">

The [recommended preset](/config#recommendedpreset) includes `vercelImage()`, which turns on [Vercel Image Optimization](https://vercel.com/docs/image-optimization) when the site deploys to Vercel.

</Tab>
<Tab value="Netlify">

The [recommended preset](/config#recommendedpreset) includes `netlifyImage()`, which turns on the [Netlify Image CDN](https://docs.netlify.com/build/image-cdn/overview/) when the site deploys to Netlify.

</Tab>
<Tab value="Cloudflare">

Turn on [image transformations](https://developers.cloudflare.com/images/transform-images/transform-via-url/) for your site's zone, then add `cloudflareImage()`:

```ts title="vuesho.config.ts"
import { cloudflareImage } from "vuesho/config"; // [!code ++]

createSite(docs.toSource()).plugins(
  recommendedPreset(),
  cloudflareImage(), // [!code ++]
);
```

The build doesn't check remote images against `remotePatterns` here, since Cloudflare checks them against the hosts in the zone's settings.

</Tab>
<Tab value="Node.js">

`selfHostedImage()` optimizes images with [sharp](https://sharp.pixelplumbing.com) on the site's server, and in `vuesho dev`. Once deployed, it fetches each image of the site from the [site URL](/seo#site-url), so the build needs `site.baseUrl`:

```npm
npm i sharp
```

```ts title="vuesho.config.ts"
import { selfHostedImage } from "vuesho/image/self-hosted"; // [!code ++]

createSite(docs.toSource())
  .plugins(
    recommendedPreset(),
    selfHostedImage(), // [!code ++]
  )
  .config({ site: { baseUrl: "https://docs.acme.dev" } });
```

`selfHostedImage()` needs a server, so a [static build](/deploying#static-hosting) with it fails. The server caches each optimized image in [Nitro's cache](https://nitro.build/docs/cache).

</Tab>
<Tab value="Static host">

A static host without an image service, like GitHub Pages, serves the original files, which keep their sizes and placeholders. A static build deployed to Vercel or Netlify still uses the host's optimizer.

</Tab>
</Tabs>

Optimizers skip SVG images, `data:` URLs and an `Image` with `unoptimized`. With `dangerouslyAllowSVG: true`, Vercel and Cloudflare optimize SVG images too.

### Optimizer Options

To configure Vercel's or Netlify's optimizer, set `image: false` on the recommended preset, and add the optimizer yourself:

```ts title="vuesho.config.ts"
import { createSite, recommendedPreset, vercelImage } from "vuesho/config"; // [!code highlight]
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(
  recommendedPreset({ image: false }), // [!code highlight]
  vercelImage({ formats: ["image/avif", "image/webp"], minimumCacheTTL: 3600 }), // [!code ++]
);
```

<Tabs :items="['Vercel', 'Netlify', 'Cloudflare', 'Node.js']">
<Tab value="Vercel">
<auto-type-table name="VercelImageOptions" type='import("vuesho/config").VercelImageOptions' />
</Tab>
<Tab value="Netlify">
<auto-type-table name="NetlifyImageOptions" type='import("vuesho/config").NetlifyImageOptions' />
</Tab>
<Tab value="Cloudflare">
<auto-type-table name="CloudflareImageOptions" type='import("vuesho/config").CloudflareImageOptions' />
</Tab>
<Tab value="Node.js">
<auto-type-table name="SelfHostedImageOptions" type='import("vuesho/image/self-hosted").SelfHostedImageOptions' />
</Tab>
</Tabs>

### Remote Images

An optimizer fetches only the remote images that its `remotePatterns` match. A page with a remote image that no pattern matches fails the build:

```ts title="vuesho.config.ts"
createSite(docs.toSource()).plugins(
  recommendedPreset({ image: false }),
  vercelImage({
    remotePatterns: [{ protocol: "https", hostname: "images.example.com" }], // [!code highlight]
  }),
);
```

A pattern matches each part of a URL, and a part it leaves out matches anything. With `selfHostedImage()`, a redirect's target must match too.

<auto-type-table name="RemotePattern" type='import("vuesho/config").RemotePattern' />

<Callout type="warn" title="Pages Rendered on Request">
  The build doesn't check the pages of a [dynamic source](/dynamic-rendering). List their image hosts in `remotePatterns`, or those images won't load on the deployed site.
</Callout>

### Other Optimizers

A plugin can add another image service. Its `rootProps` hook returns `image` with a URL template. Vuesho fills the template's `{src}`, `{width}` and `{quality}` for each image:

```ts title="acme-image.ts"
import type { AppShape, Plugin } from "vuesho/config";

export function acmeImage<C extends AppShape>(): Plugin<C> {
  return {
    name: "acme-image",
    rootProps: () => ({
      image: {
        url: "https://images.acme.dev/{src}?w={width}&q={quality}",
        deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
      },
    }),
  };
}
```

<auto-type-table name="ImageOptimizer" type='import("vuesho/config").ImageOptimizer' />

When the optimizer has `remotePatterns`, the build checks the remote images against them.
