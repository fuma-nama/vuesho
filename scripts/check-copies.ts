// Checks the modules that the packages copy or port from Fumadocs against their sources, for the update of the packages
// of Fumadocs that they bundle. Such a module starts with a line that names its sources in the repository of Fumadocs,
// and the tag of the package whose version it follows:
//
//   // Copied from `packages/openapi/src/utils/schema.ts` of Fumadocs at `fumadocs-openapi@12.6.7`.
//
// "Ported" instead of "Copied" marks a module that follows its sources in Vue, so its code differs from theirs.
//
//   node scripts/check-copies.ts <checkout of Fumadocs> [--code]
//
// The version must be the one that the package of the module pins, since the copied half of a package works with the
// half that its build bundles. After an update of the dependency, it prints the changes of the sources between the two
// versions, which the modules then follow, and fails until their lines name the new version. With `--code`, it prints
// how the code of each copy differs from its sources at the pinned version. The comments are left out and both sides
// are formatted alike, since a copy rewords the comments of its sources.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** A module of a package that copies or ports sources of Fumadocs. */
interface Module {
  /** The module, as a path from the root of the repository. */
  file: string;
  /** Whether it copies its sources, rather than ports them. */
  copy: boolean;
  /** The tag whose version the module follows. */
  tag: string;
  /** The tag of the version that its package pins. */
  pinnedTag: string;
  /** Its sources, as paths in the repository of Fumadocs. */
  sources: string[];
}

/** The fields of the manifest of a package that this reads. */
interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const [fumadocs, ...flags] = process.argv.slice(2);
if (!fumadocs) {
  throw new Error("Usage: node scripts/check-copies.ts <checkout of Fumadocs> [--code]");
}
const root = path.resolve(import.meta.dirname, "..");
const git = (...args: string[]) =>
  execFileSync("git", ["-C", fumadocs, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
const exists = (rev: string) =>
  spawnSync("git", ["-C", fumadocs, "cat-file", "-e", rev], { stdio: "ignore" }).status === 0;

const modules: Module[] = [];
const problems: string[] = [];
for (const pkg of readdirSync(path.join(root, "packages"))) {
  const src = path.join(root, "packages", pkg, "src");
  let files: string[];
  try {
    files = readdirSync(src, { recursive: true, encoding: "utf8" });
  } catch {
    continue;
  }
  const manifest: Manifest = JSON.parse(
    readFileSync(path.join(root, "packages", pkg, "package.json"), "utf8"),
  );
  for (const name of files) {
    if (!name.endsWith(".ts")) continue;
    const file = path.join("packages", pkg, "src", name);
    const head: string[] = [];
    for (const line of readFileSync(path.join(root, file), "utf8").split("\n")) {
      if (!line.startsWith("//")) break;
      head.push(line.slice(2).trim());
    }
    const match = /^(Copied|Ported) from (.+?) of Fumadocs at `([^`]+)`\./.exec(head.join(" "));
    if (!match) continue;
    const verb = match[1];
    const names = match[2]!;
    const tag = match[3]!;
    const at = tag.lastIndexOf("@");
    const dependency = tag.slice(0, at);
    const pinned = manifest.devDependencies?.[dependency] ?? manifest.dependencies?.[dependency];
    if (!pinned) {
      problems.push(
        `${file} follows ${dependency}, which packages/${pkg}/package.json doesn't pin.`,
      );
      continue;
    }
    const sources = [...names.matchAll(/`([^`]+)`/g)].map(([, source]) => source!);
    modules.push({
      file,
      copy: verb === "Copied",
      tag,
      pinnedTag: `${dependency}@${pinned}`,
      sources,
    });
  }
}

for (const tag of new Set(modules.flatMap((m) => [m.tag, m.pinnedTag]))) {
  if (!exists(`${tag}^{commit}`)) {
    throw new Error(
      `${tag} isn't a tag of ${fumadocs}. Fetch the tags of Fumadocs, then run this again.`,
    );
  }
}

// The modules that follow each source, for each update from a version to the pinned one.
const updates = new Map<string, string[]>();
for (const { file, tag, pinnedTag, sources } of modules) {
  for (const source of sources) {
    if (!exists(`${tag}:${source}`)) {
      problems.push(`${file} follows ${source}, which ${tag} doesn't have.`);
    }
  }
  if (tag === pinnedTag) continue;
  problems.push(`${file} follows ${tag}, while its package pins ${pinnedTag}.`);
  for (const source of sources) {
    const key = `${tag} ${pinnedTag} ${source}`;
    const files = updates.get(key);
    if (files) files.push(file);
    else updates.set(key, [file]);
  }
}
for (const [key, files] of updates) {
  const [from, to, source] = key.split(" ") as [string, string, string];
  const diff = git("diff", from, to, "--", source);
  console.log(`\n${source} from ${from} to ${to}, which ${files.join(", ")} follow:`);
  console.log(diff || "No change, so the line of the module can name the new version.");
}

if (flags.includes("--code")) {
  const { default: ts } = await import("typescript");
  const { format } = await import("oxfmt");
  const printer = ts.createPrinter({ removeComments: true });
  /** The code of a module without its comments, formatted as the repository formats its own. */
  const codeOf = async (fileName: string, text: string) => {
    const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false, kind);
    return (await format(fileName, printer.printFile(sourceFile))).code;
  };

  const dir = mkdtempSync(path.join(tmpdir(), "vuesho-copies-"));
  try {
    for (const { file, copy, pinnedTag, sources } of modules) {
      if (!copy) continue;
      const theirs = await Promise.all(
        sources.map((source) => codeOf(source, git("show", `${pinnedTag}:${source}`))),
      );
      const ours = await codeOf(file, readFileSync(path.join(root, file), "utf8"));
      const left = path.join(pinnedTag, sources[0]!);
      const right = path.join("vuesho", file);
      for (const [name, code] of [
        [left, theirs.join("\n")],
        [right, ours],
      ] as const) {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        writeFileSync(path.join(dir, name), code);
      }
      console.log(`\n${file} against ${sources.join(", ")} at ${pinnedTag}:`);
      spawnSync("git", ["--no-pager", "diff", "--no-index", "--no-prefix", left, right], {
        cwd: dir,
        stdio: "inherit",
      });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (problems.length > 0) {
  console.error(`\n${problems.join("\n")}`);
  process.exitCode = 1;
} else {
  const tags = new Map<string, number>();
  for (const { tag } of modules) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  const counts = [...tags].map(([tag, count]) => `${count} at ${tag}`);
  console.log(
    `${modules.length} modules follow their sources at the pinned versions: ${counts.join(", ")}.`,
  );
}
