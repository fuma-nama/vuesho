import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const packagesDir = path.join(root, "packages");

function run(script: string, args: string[]): void {
  execFileSync(process.execPath, [script, ...args], { cwd: root, stdio: "inherit" });
}

function getLanguagePackage(packageDir: string): string {
  const manifest = readFileSync(path.join(packageDir, "package.json"), "utf8");
  return manifest.includes('"@fumapress/language"') ? "@fumapress/language" : "@fumadocs/language";
}

const generated: string[] = [];
for (const name of readdirSync(packagesDir)) {
  const packageDir = path.join(packagesDir, name);

  for (const keysFile of ["src/.translations/keys.json", "src/ui/.translations/keys.json"]) {
    const keys = path.join(packageDir, keysFile);
    if (!existsSync(keys)) continue;

    run("scripts/gen-language.ts", [keys, getLanguagePackage(packageDir)]);
    generated.push(path.dirname(keys));
  }

  const icons = name === "vuesho" ? "src/ui/icons/index.ts" : "src/ui/icons.ts";
  if (existsSync(path.join(packageDir, icons))) {
    run("packages/vuesho/scripts/gen-icons.ts", [packageDir]);
    generated.push(path.join(packageDir, icons));
  }
}

const changed = execFileSync("git", ["status", "--porcelain", "--", ...generated], {
  cwd: root,
  encoding: "utf8",
});
if (changed) {
  console.error(
    `These generated files differ from what their scripts write:\n${changed}\nRun \`node scripts/check-generated.ts\` and commit the result.`,
  );
  process.exitCode = 1;
}
