import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Node } from "typescript/ast";

interface Upstream {
  repository: string;
  branch: string;
  commit: string;
  ports: Record<string, string[]>;
  skipped: Record<string, string>;
}

interface Module {
  file: string;
  copy: boolean;
  repository: string;
  sources: string[];
}

interface Manifest {
  name: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const root = path.resolve(import.meta.dirname, "..");
const command = process.argv[2] ?? "check";
if (!["check", "status", "code"].includes(command)) {
  throw new Error("Usage: node scripts/upstream.ts [check | status | code]");
}
const record: Record<string, Upstream> = JSON.parse(
  readFileSync(path.join(import.meta.dirname, "upstream.json"), "utf8"),
);
const problems: string[] = [];

function git(dir: string, ...args: string[]): string {
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
}

function hasObject(dir: string, object: string): boolean {
  return spawnSync("git", ["-C", dir, "cat-file", "-e", object], { stdio: "ignore" }).status === 0;
}

function fetchRepository(name: string, upstream: Upstream, full: boolean): string {
  const dir = path.join(root, "node_modules/.cache/vuesho-upstream", name);
  if (!existsSync(path.join(dir, ".git"))) {
    mkdirSync(dir, { recursive: true });
    git(dir, "init", "-q");
    git(dir, "remote", "add", "origin", upstream.repository);
  }
  if (full) {
    const shallow = git(dir, "rev-parse", "--is-shallow-repository").trim() === "true";
    git(
      dir,
      "fetch",
      "-q",
      "--filter=blob:none",
      ...(shallow ? ["--unshallow"] : []),
      "origin",
      upstream.branch,
    );
  } else if (!hasObject(dir, `${upstream.commit}^{commit}`)) {
    git(dir, "fetch", "-q", "--filter=blob:none", "--depth=1", "origin", upstream.commit);
  }
  return dir;
}

function listPackages(dir: string, commit: string): string[] {
  return git(dir, "ls-tree", "--name-only", commit, "packages/").split("\n").filter(Boolean);
}

function readWorkspaceManifests(): Map<string, Manifest> {
  const manifests = new Map<string, Manifest>();
  for (const group of ["packages", "apps", "examples"]) {
    for (const name of readdirSync(path.join(root, group))) {
      const file = path.join(root, group, name, "package.json");
      if (existsSync(file)) {
        manifests.set(`${group}/${name}`, JSON.parse(readFileSync(file, "utf8")));
      }
    }
  }
  return manifests;
}

function readModules(): Module[] {
  const modules: Module[] = [];
  for (const pkg of readdirSync(path.join(root, "packages"))) {
    const src = path.join(root, "packages", pkg, "src");
    if (!existsSync(src)) continue;
    for (const name of readdirSync(src, { recursive: true, encoding: "utf8" })) {
      if (!name.endsWith(".ts")) continue;
      const file = path.join("packages", pkg, "src", name);
      const head: string[] = [];
      for (const line of readFileSync(path.join(root, file), "utf8").split("\n")) {
        if (!line.startsWith("//")) break;
        head.push(line.slice(2).trim());
      }
      const match = /^(Copied|Ported) from (.+?) of (Fumadocs|Fumapress)\./.exec(head.join(" "));
      if (!match) continue;
      modules.push({
        file,
        copy: match[1] === "Copied",
        repository: match[3]!.toLowerCase(),
        sources: [...match[2]!.matchAll(/`([^`]+)`/g)].map(([, source]) => source!),
      });
    }
  }
  return modules;
}

function stripRange(version: string): string {
  return version.replace(/^[\^~=]/, "");
}

const manifests = readWorkspaceManifests();
const modules = readModules();
const dirs = new Map<string, string>();
for (const [name, upstream] of Object.entries(record)) {
  const dir = fetchRepository(name, upstream, command === "status");
  dirs.set(name, dir);
  const { commit } = upstream;

  for (const folder of listPackages(dir, commit)) {
    if (!upstream.ports[folder] && !upstream.skipped[folder]) {
      problems.push(`${name}: ${folder} is neither ported nor skipped in scripts/upstream.json.`);
    }
  }
  for (const folder of Object.keys(upstream.skipped)) {
    if (!hasObject(dir, `${commit}:${folder}`)) {
      problems.push(
        `${name}: ${folder} isn't in ${commit.slice(0, 9)}, but scripts/upstream.json skips it.`,
      );
    }
  }
  for (const [folder, ports] of Object.entries(upstream.ports)) {
    if (!hasObject(dir, `${commit}:${folder}`)) {
      problems.push(
        `${name}: ${folder} isn't in ${commit.slice(0, 9)}, but scripts/upstream.json ports it.`,
      );
    }
    for (const port of ports) {
      if (!manifests.has(port)) {
        problems.push(`${name}: ${folder} is ported by ${port}, which isn't a package.`);
      }
    }
  }

  const versions = new Map<string, string>();
  for (const folder of listPackages(dir, commit)) {
    if (!hasObject(dir, `${commit}:${folder}/package.json`)) continue;
    const manifest: Manifest = JSON.parse(git(dir, "show", `${commit}:${folder}/package.json`));
    if (manifest.version) versions.set(manifest.name, manifest.version);
  }
  for (const [port, manifest] of manifests) {
    for (const field of ["dependencies", "devDependencies", "peerDependencies"] as const) {
      for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
        const version = versions.get(dependency);
        if (!version || range.startsWith("workspace:") || stripRange(range) === version) continue;
        problems.push(
          `${port}/package.json: ${dependency} is ${range}, while ${name} is at ${version} in ${commit.slice(0, 9)}.`,
        );
      }
    }
  }

  for (const module of modules) {
    if (module.repository !== name) continue;
    for (const source of module.sources) {
      if (!hasObject(dir, `${commit}:${source}`)) {
        problems.push(
          `${module.file} follows ${source}, which ${name} lacks in ${commit.slice(0, 9)}.`,
        );
      }
    }
  }

  if (command === "status") {
    const target = git(dir, "rev-parse", "FETCH_HEAD").trim();
    git(dir, "checkout", "-q", "--detach", target);
    const count = git(dir, "rev-list", "--count", "--no-merges", `${commit}..${target}`).trim();
    console.log(
      `\n# ${name}: ${count} commits from ${commit.slice(0, 9)} to ${target.slice(0, 9)} (${upstream.branch}), checked out in ${path.relative(root, dir)}`,
    );
    for (const folder of listPackages(dir, target)) {
      if (!upstream.ports[folder] && !upstream.skipped[folder]) {
        console.log(`\n${folder} is new: port it, or skip it with a reason.`);
      }
    }
    for (const [folder, ports] of Object.entries(upstream.ports)) {
      const log = git(
        dir,
        "log",
        "--no-merges",
        "--format=%h %s",
        `${commit}..${target}`,
        "--",
        folder,
      ).trimEnd();
      if (log) console.log(`\n## ${folder}, ported by ${ports.join(", ")}\n\n${log}`);
    }
  }
}

if (command === "code") {
  const { API, ScriptKind } = await import("typescript/sync");
  const { getLeadingCommentRanges, getTrailingCommentRanges } =
    await import("typescript/ast/scanner");
  const { format } = await import("oxfmt");
  const api = new API();
  async function readCode(fileName: string, text: string): Promise<string> {
    const scriptKind = fileName.endsWith(".tsx") ? ScriptKind.TSX : ScriptKind.TS;
    const { sourceFile } = api.createSourceFile(fileName, text, { scriptKind });
    const comments = new Map<number, number>();
    const visit = (node: Node): void => {
      const ranges = [
        ...(getLeadingCommentRanges(text, node.pos) ?? []),
        ...(getTrailingCommentRanges(text, node.end) ?? []),
      ];
      for (const { pos, end } of ranges) comments.set(pos, end);
      node.forEachChild(visit);
    };
    visit(sourceFile);

    let code = "";
    let at = 0;
    for (const [pos, end] of [...comments].sort(([a], [b]) => a - b)) {
      code += text.slice(at, pos);
      at = end;
    }
    return (await format(fileName, (code + text.slice(at)).replace(/\n\s*\n/g, "\n"))).code;
  }

  const out = mkdtempSync(path.join(tmpdir(), "vuesho-copies-"));
  try {
    for (const { file, copy, repository, sources } of modules) {
      if (!copy) continue;
      const dir = dirs.get(repository)!;
      const { commit } = record[repository]!;
      const theirs: string[] = [];
      for (const source of sources) {
        theirs.push(await readCode(source, git(dir, "show", `${commit}:${source}`)));
      }
      const left = path.join(repository, sources[0]!);
      const right = path.join("vuesho", file);
      for (const [name, code] of [
        [left, theirs.join("\n")],
        [right, await readCode(file, readFileSync(path.join(root, file), "utf8"))],
      ] as const) {
        mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
        writeFileSync(path.join(out, name), code);
      }
      console.log(`\n${file} against ${sources.join(", ")}:`);
      spawnSync("git", ["--no-pager", "diff", "--no-index", "--no-prefix", left, right], {
        cwd: out,
        stdio: "inherit",
      });
    }
  } finally {
    api.close();
    rmSync(out, { recursive: true, force: true });
  }
}

if (problems.length > 0) {
  console.error(`\n${problems.join("\n")}`);
  process.exitCode = 1;
}
