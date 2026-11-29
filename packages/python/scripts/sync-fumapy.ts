// Copies `fumapy`, the Python command of `fumadocs-python` that writes the JSON of a package, into this package, so a
// site installs it with `pip install ./node_modules/@vuesho/python`. The pages of this package read that JSON, so the
// copy follows the version of `fumadocs-python` below, with the license of its files.
//
//   node scripts/sync-fumapy.ts
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "1.0.5";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), "fumapy-"));
try {
  execFileSync("npm", ["pack", `fumadocs-python@${VERSION}`, "--pack-destination", dir], {
    stdio: "ignore",
  });
  execFileSync("tar", ["-xzf", path.join(dir, `fumadocs-python-${VERSION}.tgz`), "-C", dir]);
  const from = path.join(dir, "package");
  rmSync(path.join(root, "fumapy"), { recursive: true, force: true });
  cpSync(path.join(from, "fumapy"), path.join(root, "fumapy"), { recursive: true });
  cpSync(path.join(from, "LICENSE"), path.join(root, "fumapy/LICENSE"));
  cpSync(path.join(from, "pyproject.toml"), path.join(root, "pyproject.toml"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
