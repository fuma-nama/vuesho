import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { launchBrowser, type Browser, type Page } from "@vuesho/testing/browser";

vi.setConfig({ testTimeout: 60_000 });

const VUE = "3.6.0-rc.15";

const pkg = fileURLToPath(new URL("../..", import.meta.url));
const fixture = fileURLToPath(new URL("../fixtures/vapor", import.meta.url));

const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) =>
      name !== "NODE_ENV" && !name.startsWith("VITEST") && !/^(npm|pnpm)_config_/i.test(name),
  ),
);

function run(command: string, args: string[], cwd: string) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    throw new Error(
      `\`${command} ${args.join(" ")}\` failed:\n${result.error ?? ""}${result.stdout}${result.stderr}`,
    );
  }
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
    server.once("error", reject);
  });

let root: string | undefined;
let server: ChildProcess | undefined;
let browser: Browser | undefined;
let page: Page;
let origin: string;

beforeAll(async () => {
  expect(existsSync(path.join(pkg, "dist/cli.js")), "build the package first: pnpm build").toBe(
    true,
  );
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "vuesho-vapor-")));
  cpSync(fixture, root, { recursive: true });
  run("pnpm", ["pack", "--pack-destination", root], pkg);
  const tarball = readdirSync(root).find((file) => file.endsWith(".tgz"))!;
  const { devDependencies } = JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8"));
  writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: { vue: VUE, vuesho: `file:./${tarball}` },
      devDependencies: { vite: devDependencies.vite },
    }),
  );
  run("pnpm", ["install", "--prefer-offline"], root);
  run(process.execPath, [path.join(root, "node_modules/vuesho/cli.js"), "build"], root);

  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  let output = "";
  const started = spawn(process.execPath, [".output/server/index.mjs"], {
    cwd: root,
    env: { ...env, HOST: "127.0.0.1", PORT: String(port) },
  });
  server = started;
  started.stdout.on("data", (data) => (output += data));
  started.stderr.on("data", (data) => (output += data));
  for (const end = Date.now() + 30_000; ;) {
    if (started.exitCode !== null) throw new Error(`The server exited:\n${output}`);
    const response = await fetch(origin).catch(() => undefined);
    if (response?.ok) break;
    if (Date.now() > end) throw new Error(`The server didn't answer in 30s:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  browser = await launchBrowser();
  page = await browser.open();
  await page.addInitScript(`document.addEventListener("readystatechange", () => {
    if (document.readyState !== "interactive") return;
    window.__server = {};
    // the first element of an id, as \`getElementById()\` finds it: a layout renders the nav title twice
    for (const element of document.querySelectorAll("[id]")) window.__server[element.id] ??= element;
  });`);
}, 300_000);

afterAll(async () => {
  await browser?.close();
  server?.kill();
  if (root) rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

beforeEach(() => {
  page.problems.length = 0;
});

const shown = (path: string) =>
  page.waitFor(
    `document.documentElement.dataset.shown === ${JSON.stringify(path)}`,
    `the app to show ${path}`,
  );

async function navigate(action: () => Promise<unknown>, path: string) {
  await page.evaluate("delete document.documentElement.dataset.shown");
  await action();
  await shown(path);
}

async function load(path: string) {
  await page.goto(origin + path);
  await shown(path);
  await page.evaluate("window.__document = Math.random()");
}

const kept = (id: string) =>
  page.evaluate(
    `!!window.__server[${JSON.stringify(id)}] && window.__server[${JSON.stringify(id)}] === document.getElementById(${JSON.stringify(id)})`,
  );

const documentMark = () => page.evaluate<number>("window.__document");

test("the server renders a Vapor custom page with its scoped style, a Vapor Markdown page and the Vapor slots of the theme", async () => {
  const counter = await (await fetch(`${origin}/counter`)).text();
  expect(counter).toContain("<title>Counter");
  expect(counter).toMatch(/<p id="greeting"[^>]*>Hello from the server<\/p>/);
  expect(counter).toMatch(/<button id="page-button"[^>]*>Clicked 0 times<\/button>/);
  expect(counter).toMatch(/<p id="box-text"[^>]*>The slot of the box, 0 bumps<\/p>/);
  expect(counter).toMatch(/<span id="banner-text">Banner on \/counter: 0 clicks<\/span>/);
  const scope = /<h1 class="vapor-title" (data-v-[0-9a-f]+)/.exec(counter)?.[1];
  expect(scope, counter).toBeDefined();
  const assets = path.join(root!, ".output/public/assets");
  const css = readdirSync(assets)
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(path.join(assets, file), "utf8"))
    .join("\n");
  expect(css).toContain(`.vapor-title[${scope}]`);

  const markdown = await (await fetch(`${origin}/vapor`)).text();
  expect(markdown).toContain("<title>Vapor Markdown");
  expect(markdown).toMatch(/<button id="md-button"[^>]*>Clicked 0 times<\/button>/);
  expect(markdown).toContain("A box in Markdown");
  expect(markdown).not.toContain("Nothing renders.");
  expect(markdown).toMatch(/<span id="banner-text">Banner on \/vapor: 0 clicks<\/span>/);
  expect(markdown).toMatch(/<a id="vapor-nav-title" href="\/" class="[^"]+">Vapor site<\/a>/);
});

test("a Vapor custom page hydrates without a warning, and responds to clicks and emits", async () => {
  await load("/counter");
  for (const id of ["page-button", "greeting", "box-text", "vapor-banner"]) {
    expect(await kept(id), `#${id}`).toBe(true);
  }
  await page.click("#page-button");
  await page.click("#page-button");
  await page.waitForText("#page-button", "Clicked 2 times");
  await page.click("#box-bump");
  await page.waitForText("#box-text", "The slot of the box, 1 bumps");
  await page.click("#box-toggle");
  await page.waitForText("#box-text", null);
  await page.waitForText("#box-toggle", "Show");
  await page.click("#box-toggle");
  await page.waitForText("#box-text", "The slot of the box, 1 bumps");
  await page.click("#banner-click");
  await page.waitForText("#banner-text", "Banner on /counter: 1 clicks");
  expect(page.problems).toEqual([]);
});

test("the app navigates on the client from a Vapor page and to it", async () => {
  await load("/counter");
  await page.click("#banner-click");
  await page.waitForText("#banner-text", "Banner on /counter: 1 clicks");
  const mark = await documentMark();
  await navigate(() => page.click("#to-home"), "/");
  expect(await page.text("#page-button")).toBe(null);
  await page.waitForText("#banner-text", "Banner on /: 1 clicks");

  await navigate(() => page.click('article a[href="/counter"]'), "/counter");
  await page.waitForText("#page-button", "Clicked 0 times");
  expect(await page.text("#greeting")).toBe("Hello from the server");
  await page.click("#page-button");
  await page.waitForText("#page-button", "Clicked 1 times");
  await page.click("#box-bump");
  await page.waitForText("#box-text", "The slot of the box, 1 bumps");

  await navigate(() => page.evaluate("history.back()"), "/");
  await navigate(() => page.evaluate("history.forward()"), "/counter");
  await page.waitForText("#page-button", "Clicked 0 times");
  expect(await documentMark()).toBe(mark);
  expect(page.problems).toEqual([]);
});

test("a Vapor Markdown page hydrates without a warning, responds, and navigates on the client", async () => {
  await load("/vapor");
  for (const id of ["md-button", "box-bump", "box-slot", "vapor-banner", "vapor-nav-title"]) {
    expect(await kept(id), `#${id}`).toBe(true);
  }
  await page.click("#md-button");
  await page.waitForText("#md-button", "Clicked 1 times");
  await page.click("#box-bump");
  await page.waitForText("#md-button", "Clicked 11 times");
  await page.click("#box-toggle");
  await page.waitForText("#box-slot", null);
  await page.click("#box-toggle");
  await page.waitForText("#box-slot", "The slot of the box, with a link to the counter.");

  const mark = await documentMark();
  await navigate(() => page.click('#box-slot a[href="/counter"]'), "/counter");
  await page.waitForText("#page-button", "Clicked 0 times");
  await navigate(() => page.evaluate("history.back()"), "/vapor");
  await page.waitForText("#md-button", "Clicked 0 times");
  await page.click("#md-button");
  await page.waitForText("#md-button", "Clicked 1 times");
  expect(await documentMark()).toBe(mark);
  expect(page.problems).toEqual([]);
});
