import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { expect, onTestFinished } from "vitest";

const pkg = path.resolve(import.meta.dirname, "../../vuesho");
export const cli = path.join(pkg, "cli.js");

export function runVuesho(
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeout?: number } = {},
) {
  expect(existsSync(path.join(pkg, "dist/cli.js")), "build the package first: pnpm build").toBe(
    true,
  );

  const result = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", ...options });
  return { status: result.status, signal: result.signal, log: result.stdout + result.stderr };
}

export function build(root: string, env?: NodeJS.ProcessEnv): string {
  const { status, log } = runVuesho(["build", root], { env: { ...process.env, ...env } });
  expect(status, log).toBe(0);
  return log;
}

// Node gives its options, like this `--import`, to the worker threads of the server too, which read no input of theirs.
const EXIT_WITH_PARENT = `data:text/javascript,${encodeURIComponent(
  'import { isMainThread } from "node:worker_threads"; if (isMainThread) process.stdin.on("close", () => process.exit(1)).resume();',
)}`;

export function listen(args: string[], env?: NodeJS.ProcessEnv): Promise<URL> {
  // srvx, the server of Nitro, prints its URL only without `TEST` in the environment, which Vitest sets.
  const { TEST: _, ...inherited } = process.env;
  // Without `PORT`, a built server listens at port 3000 on every address. Node reuses an address, so it starts even when
  // `vuesho dev` or `vuesho preview` of a test running beside it holds `localhost:3000` (Nitro's default for Vite), and
  // that server, bound to the address itself, answers the requests to `localhost`. `PORT=0` has the system pick a port.
  // The server exits when its standard input closes, which happens when the process that started it ends, also when a
  // test worker dies after a timeout, where `onTestFinished` never runs.
  const child = spawn(process.execPath, ["--import", EXIT_WITH_PARENT, ...args], {
    env: { ...inherited, PORT: "0", ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  onTestFinished(() => void child.kill());

  let output = "";
  return new Promise((resolve, reject) => {
    const read = (data: Buffer) => {
      output += data;
      const url = /https?:\/\/localhost:\d+\//.exec(stripVTControlCharacters(output))?.[0];
      if (url) resolve(new URL(url));
    };

    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", (code) => reject(new Error(`The server exited with ${code}:\n${output}`)));
  });
}

export function listFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isDirectory()) files.push(path.join(entry.parentPath, entry.name));
  }

  return files;
}
