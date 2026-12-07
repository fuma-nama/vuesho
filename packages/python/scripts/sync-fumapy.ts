import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "1.0.6";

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
  // The npm package of `fumadocs-python` leaves out the license of `fumapy`, which is the repository's.
  const license = await fetch(
    `https://raw.githubusercontent.com/fuma-nama/fumadocs/fumadocs-python%40${VERSION}/LICENSE`,
  );
  if (!license.ok) throw new Error(`The license of fumadocs-python@${VERSION}: ${license.status}`);
  writeFileSync(path.join(root, "fumapy/LICENSE"), await license.text());
  cpSync(path.join(from, "pyproject.toml"), path.join(root, "pyproject.toml"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
