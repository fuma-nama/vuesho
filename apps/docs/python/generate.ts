import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "oxfmt";

const PACKAGE = "dotenv";
const VERSION = "1.2.2";

interface Module {
  filepath: string;
  modules: Record<string, Module>;
}

const here = fileURLToPath(new URL(".", import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), "fumapy-"));
try {
  execFileSync(
    "uv",
    [
      "run",
      "--no-project",
      "--python",
      "3.13",
      "--with",
      path.join(here, "../../../packages/python"),
      "--with",
      `python-dotenv==${VERSION}`,
      "fumapy-generate",
      PACKAGE,
      "--dir",
      dir,
    ],
    { stdio: "inherit" },
  );

  const root: Module = JSON.parse(readFileSync(path.join(dir, `${PACKAGE}.json`), "utf8"));
  const sitePackagesDir = path.dirname(path.dirname(root.filepath));
  const relativize = (mod: Module) => {
    mod.filepath = path.relative(sitePackagesDir, mod.filepath).split(path.sep).join("/");
    for (const child of Object.values(mod.modules)) relativize(child);
  };
  relativize(root);
  const out = path.join(here, `${PACKAGE}.json`);
  const { code, errors } = await format(out, JSON.stringify(root));
  if (errors.length > 0) throw new Error(`oxfmt can't format ${out}`, { cause: errors });
  writeFileSync(out, code);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
