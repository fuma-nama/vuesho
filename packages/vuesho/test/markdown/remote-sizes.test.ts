import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, onTestFinished, test, vi } from "vitest";
import { runVuesho } from "@vuesho/testing/cli";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";

const png = readFileSync(new URL("../fixtures/image.png", import.meta.url));

test("`vuesho dev` reads the size of an image of another site once, when its page is requested", async () => {
  // A site of images, whose `/a.png` is an image of 3 by 2 pixels.
  let reads = 0;
  const images = createServer((request, response) => {
    if (request.url === "/a.png") {
      reads++;
      response.end(png);
    } else response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => images.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => void images.close());
  const url = `http://127.0.0.1:${(images.address() as AddressInfo).port}/a.png`;
  const root = await writeProject({
    "content/index.md": `---\ntitle: Home\n---\n\n![A](${url})\n`,
  });
  const html = await (await fetch(await listenDev(await startDev(root)))).text();
  const image = [...html.matchAll(/<img [^>]*>/g)].find(([tag]) => tag.includes(url))?.[0];
  expect(image).toContain('width="3"');
  expect(image).toContain('height="2"');
  // The compile read it, and the server's module of the page holds the size, which Nitro's dev runner, in another
  // thread, imports.
  expect(reads).toBe(1);
});

test("the build fails on a page whose image of another site has a size that can't be read, naming its file and line, though the page renders on demand", async () => {
  // Nothing listens on the port, so the read fails at once.
  const url = "http://127.0.0.1:9/a.png";
  const root = await writeProject({
    "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
    "content/remote.md": `---\ntitle: Remote\n---\n\n![A](${url})\n`,
    "vite.config.ts": `import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({ plugins: [vuesho()], nitro: { routeRules: { "/remote": { prerender: false } } } });
`,
  });
  const { status, log } = runVuesho(["build", root]);
  expect(status).not.toBe(0);
  expect(log).toContain(`content/remote.md:5:1: The size of the image \`${url}\` can't be read`);
});

test("the build fails on a page it generates, whose image of another site has a size that can't be read, naming its URL, file and line", async () => {
  const url = "http://127.0.0.1:9/a.png";
  const root = await writeProject({
    "content/index.md": "---\ntitle: Home\n---\n\nHello.\n",
    "content/remote.md": `---\ntitle: Remote\n---\n\n![A](${url})\n`,
  });
  const { status, log } = runVuesho(["build", root]);
  expect(status).not.toBe(0);
  expect(log).toContain(`content/remote.md:5:1: The size of the image \`${url}\` can't be read`);
});

test("the build reads the size of an image of another site once, though the read fails and the page renders twice", async () => {
  // A site of images in a process of its own, since the build blocks this one, which prints each request and answers
  // 404.
  const images = spawn(process.execPath, [
    "-e",
    `const server = require("node:http")
  .createServer((request, response) => { console.log(request.url); response.writeHead(404).end(); })
  .listen(0, "127.0.0.1", () => console.log(server.address().port));`,
  ]);
  onTestFinished(() => void images.kill());
  let printed = "";
  images.stdout.on("data", (data) => (printed += String(data)));
  await vi.waitFor(() => expect(printed).toMatch(/^\d+\n/));
  const url = `http://127.0.0.1:${printed.trim()}/b.png`;
  const root = await writeProject({
    "content/index.md": `---\ntitle: Home\n---\n\n![B](${url})\n`,
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).config({ markdown: { imageSize: { onError: "hide" } } });
`,
  });
  const { status, log } = runVuesho(["build", root]);
  expect(status, log).toBe(0);
  // The document and the data of the page each render it.
  await vi.waitFor(() => expect(printed).toContain("/b.png"));
  expect(printed.split("\n").filter((line) => line === "/b.png")).toHaveLength(1);
});
