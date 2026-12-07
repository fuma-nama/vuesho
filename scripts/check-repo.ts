import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

interface Manifest {
  name: string;
  private?: boolean;
  bin?: string | Record<string, string>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

const root = path.resolve(import.meta.dirname, "..");
const problems: string[] = [];

function git(...args: string[]): string[] {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
}

function readManifest(file: string): Manifest {
  return JSON.parse(readFileSync(path.join(root, file), "utf8"));
}

const files = git("ls-files");
const manifests = new Map<string, Manifest>();
for (const file of files) {
  if (/^(packages|apps|examples)\/[^/]+\/package\.json$/.test(file)) {
    manifests.set(path.dirname(file), readManifest(file));
  }
}

const bins = new Set<string>();
for (const [dir, manifest] of manifests) {
  const entries =
    typeof manifest.bin === "string" ? [manifest.bin] : Object.values(manifest.bin ?? {});
  for (const bin of entries) bins.add(path.join(dir, bin));
}
for (const file of files) {
  if (/\.(js|mjs|cjs|jsx)$/.test(file) && !bins.has(file) && !file.includes("/test/fixtures/")) {
    problems.push(`${file}: code is TypeScript. Rename it to .ts.`);
  }
}

for (const file of files) {
  if (!file.endsWith(".vue")) continue;
  if (readFileSync(path.join(root, file), "utf8").includes("<Suspense")) {
    problems.push(
      `${file}: no \`<Suspense>\`. Fill a ref, on the server with \`onServerPrefetch()\`.`,
    );
  }
}

const BUNDLED = /^(react|react-dom|next|fumadocs-[a-z-]+|@fumadocs\/[a-z-]+)$/;
for (const [dir, manifest] of manifests) {
  if (manifest.private || !dir.startsWith("packages/")) continue;
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"] as const) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      if (BUNDLED.test(name)) {
        problems.push(
          `${dir}/package.json: move ${name} from ${field} to devDependencies, so the build bundles it.`,
        );
      }
    }
  }
  if (manifest.dependencies?.vuesho) {
    problems.push(`${dir}/package.json: move vuesho from dependencies to peerDependencies.`);
  }
}

const published = new Set<string>();
for (const manifest of manifests.values()) {
  if (!manifest.private) published.add(manifest.name);
}
for (const file of files) {
  if (!file.startsWith(".tegami/") || !file.endsWith(".md")) continue;
  if (!/^\.tegami\/\d{4}-\d{2}-\d{2}-[0-9a-f]{6}\.md$/.test(file)) {
    problems.push(
      `${file}: name a release note \`YYYY-MM-DD-{hash}.md\`, with six hexadecimal digits.`,
    );
  }
  const frontmatter = /^---\n([\s\S]*?)\n---/.exec(readFileSync(path.join(root, file), "utf8"));
  if (!frontmatter) {
    problems.push(`${file}: a release note starts with frontmatter that lists its packages.`);
    continue;
  }
  for (const [, name] of frontmatter[1]!.matchAll(/^ {2}"?([^":\s]+)"?:/gm)) {
    if (!published.has(name!)) {
      problems.push(`${file}: ${name} isn't a published package of the repository.`);
    }
  }
}

for (const file of files) {
  if (!file.startsWith("apps/docs/content/") || !/\.mdx?$/.test(file)) continue;
  const lines = readFileSync(path.join(root, file), "utf8").split("\n");
  for (const [index, line] of lines.entries()) {
    if (/\b(dark|light) theme\b|\btheme (toggle|switch)/i.test(line)) {
      problems.push(
        `${file}:${index + 1}: say "color mode" for light and dark; the theme is the theme module.`,
      );
    }
    if (/`use[A-Z]\w*\(\)` hooks?\b/.test(line)) {
      problems.push(
        `${file}:${index + 1}: a \`useX()\` is a composable; "hook" is a hook of a plugin or the router.`,
      );
    }
  }
}

// The release commits as GitHub Actions, in the version pull request and in its merge, which a pull request from `dev`
// to `main` carries too.
const RELEASE_AUTHOR = "github-actions[bot]";
const base = process.env.GITHUB_BASE_REF;
if (base) {
  const releaseFiles = new Set<string>();
  let author = "";
  for (const line of git("log", "--format=%x00%an", "--name-only", `origin/${base}..HEAD`)) {
    if (line.startsWith("\0")) {
      author = line.slice(1);
    } else if (
      author !== RELEASE_AUTHOR &&
      (line === ".tegami/publish-lock.yaml" || path.basename(line) === "CHANGELOG.md")
    ) {
      releaseFiles.add(line);
    }
  }

  for (const file of releaseFiles) {
    problems.push(`${file}: only the release writes it. Add a note under .tegami/ instead.`);
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
}
