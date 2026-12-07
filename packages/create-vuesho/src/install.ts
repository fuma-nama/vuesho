import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { PackageManager } from "./package-manager";

interface RunResult {
  code: number | null;
  output: string;
}

function run(
  command: string,
  args: string[],
  cwd: string,
  options: { inherit?: boolean; env?: NodeJS.ProcessEnv } = {},
): Promise<RunResult> {
  return new Promise((resolve) => {
    // The package managers are scripts on Windows, which only a shell runs, and Node deprecates arguments beside a
    // shell, so the command is one line there. The arguments are the command's own.
    const shell = process.platform === "win32" && command !== "git";
    const spawnOptions = {
      cwd,
      env: options.env ?? process.env,
      stdio: options.inherit ? ("inherit" as const) : ("pipe" as const),
      shell,
    };
    const child = shell
      ? spawn([command, ...args].join(" "), spawnOptions)
      : spawn(command, args, spawnOptions);

    let output = "";
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));

    child.on("error", (error) => resolve({ code: null, output: error.message }));
    child.on("close", (code) => resolve({ code, output }));
  });
}

export async function installDependencies(manager: PackageManager, cwd: string): Promise<void> {
  // A `NODE_ENV` of `production` would leave out the devDependencies, like Vite.
  const env = { ...process.env, NODE_ENV: "development" };
  const { code, output } = await run(manager, ["install"], cwd, { inherit: true, env });
  if (code !== 0) throw new Error(`\`${manager} install\` failed${output ? `: ${output}` : "."}`);
}

export async function initGit(cwd: string): Promise<boolean> {
  if ((await run("git", ["--version"], cwd)).code !== 0) return false;
  if ((await run("git", ["rev-parse", "--is-inside-work-tree"], cwd)).code === 0) return false;
  if ((await run("git", ["init"], cwd)).code !== 0) return false;

  const steps: string[][] = [];
  if ((await run("git", ["config", "init.defaultBranch"], cwd)).code !== 0) {
    steps.push(["checkout", "-b", "main"]);
  }
  steps.push(["add", "-A"], ["commit", "-m", "Initial commit from create-vuesho"]);

  for (const step of steps) {
    if ((await run("git", step, cwd)).code !== 0) {
      await rm(path.join(cwd, ".git"), { recursive: true, force: true });
      return false;
    }
  }

  return true;
}

export async function runScript(manager: PackageManager, script: string, cwd: string) {
  const { code, output } = await run(manager, ["run", script], cwd, { inherit: true });
  if (code !== 0) {
    throw new Error(`\`${manager} run ${script}\` failed${output ? `: ${output}` : "."}`);
  }
}
