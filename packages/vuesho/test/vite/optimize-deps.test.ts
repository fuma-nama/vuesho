import { symlink } from "node:fs/promises";
import path from "node:path";
import type { HotPayload } from "vite";
import { expect, test } from "vitest";
import { startDev, writeProject } from "@vuesho/testing/project";

async function scanned(root: string) {
  const optimizer = (await startDev(root)).environments.client.depsOptimizer!;
  await optimizer.scanProcessing;
  return Object.keys({ ...optimizer.metadata.optimized, ...optimizer.metadata.discovered });
}

test("Vite's scan finds the dependencies of the UI that a site uses, and none that only the server imports or that load on demand", async () => {
  const root = await writeProject({
    "content/index.md": "---\ntitle: Home\n---\n\n<Code />\n",
    "src/components/content/Code.ts":
      'export { DynamicCodeBlock as default } from "vuesho/ui/components/dynamic-codeblock";\n',
  });
  const found = await scanned(root);
  expect(found).toEqual(expect.arrayContaining(["vue", "reka-ui", "markdown-it"]));
  for (const id of found) {
    expect(id).not.toMatch(/^yaml(\/|$)|vue\/server-renderer|^@pierre\/highlights/);
  }
});

test("the dependencies of what the site imports from the packages built on Vuesho, and of its components, are pre-bundled from the start", async () => {
  const json = (fields: object) => JSON.stringify(fields);
  const root = await writeProject({
    "package.json": json({ dependencies: { "acme-ui": "1.0.0" } }),
    "content/index.md": "---\ntitle: Home\n---\n\n<Chart />\n\n<Dial />\n",
    "src/components/content/Dial.vue":
      '<script setup>\nimport dial from "acme-dial";\n</script>\n\n<template><i>{{ dial }}</i></template>\n',
    "node_modules/acme-dial/package.json": json({
      name: "acme-dial",
      type: "module",
      exports: "./index.js",
    }),
    "node_modules/acme-dial/index.js": "export default 1;\n",
    "blog/post.md": "---\ntitle: Post\n---\n\n<Gauge />\n",
    "src/components/blog/Gauge.vue":
      '<script setup>\nimport gauge from "acme-gauge";\n</script>\n\n<template><i>{{ gauge }}</i></template>\n',
    "node_modules/acme-gauge/package.json": json({
      name: "acme-gauge",
      type: "module",
      exports: "./index.js",
    }),
    "node_modules/acme-gauge/index.js": "export default 1;\n",
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const blog = defineCollections({ type: "doc", dir: "blog", components: "src/components/blog" });

export default createSite({ docs: defineDocs().toSource(), blog: blog.toSource({ baseDir: "blog" }) }).plugins({
  name: "acme",
  components: { Chart: "acme-ui/client" },
});
`,
    "vendor/acme-ui/package.json": json({
      name: "acme-ui",
      type: "module",
      exports: { "./client": "./src/client.ts", "./extra": "./src/extra.ts" },
      dependencies: { "acme-base": "1.0.0", "acme-chart": "1.0.0" },
      peerDependencies: { vuesho: "*", "acme-peer": "*" },
      peerDependenciesMeta: { "acme-peer": { optional: true } },
    }),
    "vendor/acme-ui/src/client.ts": 'export { default as Chart } from "./Chart.vue";\n',
    "vendor/acme-ui/src/Chart.vue": `<script setup lang="ts">
import { onMounted } from "vue";
import { Frame } from "acme-base/ui";

onMounted(() => import("acme-chart"));
</script>

<template><Frame /></template>
`,
    "vendor/acme-ui/src/extra.ts": 'export * from "acme-peer";\n',
    "vendor/acme-ui/node_modules/acme-chart/package.json": json({
      name: "acme-chart",
      type: "module",
      exports: "./index.js",
    }),
    "vendor/acme-ui/node_modules/acme-chart/index.js": "export default 1;\n",
    "vendor/acme-ui/node_modules/acme-base/package.json": json({
      name: "acme-base",
      type: "module",
      exports: { "./ui": "./src/ui.ts" },
      dependencies: { "acme-format": "1.0.0" },
      peerDependencies: { vuesho: "*" },
    }),
    "vendor/acme-ui/node_modules/acme-base/src/ui.ts": `import { format } from "acme-format";
import { defineComponent, h } from "vue";

export const Frame = defineComponent(() => () => h("div", format("frame")));
`,
    "vendor/acme-ui/node_modules/acme-base/node_modules/acme-format/package.json": json({
      name: "acme-format",
      type: "module",
      exports: "./index.js",
    }),
    "vendor/acme-ui/node_modules/acme-base/node_modules/acme-format/index.js":
      "export const format = (text) => text;\n",
  });
  await symlink(path.join(root, "vendor/acme-ui"), path.join(root, "node_modules/acme-ui"));
  const server = await startDev(root);
  const { client } = server.environments;
  const optimizer = client.depsOptimizer!;
  await optimizer.scanProcessing;
  const found = () =>
    Object.keys({ ...optimizer.metadata.optimized, ...optimizer.metadata.discovered }).sort();
  expect(found()).toEqual(
    expect.arrayContaining(["acme-chart", "acme-format", "acme-dial", "acme-gauge"]),
  );
  expect(found()).not.toContain("acme-peer");

  await client.waitForRequestsIdle();
  const before = found();
  const sent: HotPayload[] = [];
  const send = client.hot.send.bind(client.hot);
  client.hot.send = (payload: HotPayload) => {
    sent.push(payload);
    send(payload);
  };
  const chart = await client.transformRequest("/vendor/acme-ui/src/Chart.vue");
  expect(chart?.code).toMatch(/import\("\/node_modules\/\.vite\/deps\/acme-chart\.js/);
  const frame = await client.transformRequest("/vendor/acme-ui/node_modules/acme-base/src/ui.ts");
  expect(frame?.code).toMatch(/from "\/node_modules\/\.vite\/deps\/acme-format\.js/);
  await client.waitForRequestsIdle();
  expect(found()).toEqual(before);
  expect(sent).toEqual([]);
});
