import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const EXPECTED: Record<string, number> = {
  "/": 200,
  "/guide/markdown": 200,
  "/blog": 200,
  "/releases": 200,
  "/about": 200,
  "/cn": 200,
  "/robots.txt": 200,
  "/sitemap.xml": 200,
  "/llms.txt": 200,
  "/index.md": 200,
  "/cn.md": 200,
  "/guide/deploy.md": 200,
  "/rss.xml": 200,
  "/diagram.svg": 200,
  "/nope": 404,
  "/cn/missing": 404,
};

async function getFreePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForServer(url: string, server: { exited: boolean }): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exited) throw new Error("`vuesho dev` exited before it served the example.");
    try {
      await fetch(url);
      return;
    } catch {
      await sleep(500);
    }
  }
  throw new Error(`\`vuesho dev\` didn't answer at ${url} within a minute.`);
}

const example = path.resolve(import.meta.dirname, "../examples/basic");
const port = await getFreePort();
const origin = `http://localhost:${port}`;
const child = spawn(
  path.join(example, "node_modules/.bin/vuesho"),
  ["dev", "--port", String(port)],
  {
    cwd: example,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
const state = { exited: false };
child.on("exit", () => {
  state.exited = true;
});
let log = "";
child.stdout.on("data", (chunk: Buffer) => (log += chunk));
child.stderr.on("data", (chunk: Buffer) => (log += chunk));

const problems: string[] = [];
try {
  await waitForServer(origin, state);
  for (const [pathname, status] of Object.entries(EXPECTED)) {
    for (const method of ["GET", "HEAD"]) {
      const response = await fetch(origin + pathname, { method });
      await response.arrayBuffer();
      if (response.status !== status) {
        problems.push(`${method} ${pathname}: ${response.status}, expected ${status}`);
      }
    }
  }
  const home = await (await fetch(origin)).text();
  if (!home.includes('<div id="app"')) problems.push("GET /: the page has no app element.");
} finally {
  child.kill();
}

for (const line of log.split("\n")) {
  if (/\berror\b/i.test(line)) problems.push(`log: ${line}`);
}
if (problems.length > 0) {
  console.error(`${problems.join("\n")}\n\nThe log of \`vuesho dev\`:\n${log}`);
  process.exitCode = 1;
} else {
  console.log(
    `\`vuesho dev\` served ${Object.keys(EXPECTED).length} paths of examples/basic as expected.`,
  );
}
