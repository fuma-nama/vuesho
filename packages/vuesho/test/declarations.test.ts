import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "vitest";
import { listFiles } from "@vuesho/testing/cli";

const packages = fileURLToPath(new URL("../..", import.meta.url));

/** The built declarations of every package of the workspace, which `pnpm build` makes. */
function declarations(): string[] {
  const files: string[] = [];
  for (const name of readdirSync(packages)) {
    // A folder is a package when it has a `package.json`, as pnpm reads `packages/*`. A removed package leaves its
    // ignored files, like `dist`, in a checkout that built it.
    const manifest = path.join(packages, name, "package.json");
    if (!existsSync(manifest)) continue;
    const { exports = {} } = JSON.parse(readFileSync(manifest, "utf8")) as {
      exports?: Record<string, string>;
    };
    // Only a package with built entries has declarations in `dist`.
    if (!Object.values(exports).some((file) => file.startsWith("./dist/"))) continue;
    const found = listFiles(path.join(packages, name, "dist")).filter((file) =>
      /\.d\.[cm]?ts$/.test(file),
    );
    expect(found.length, `build ${name} first: pnpm build`).toBeGreaterThan(0);
    files.push(...found);
  }
  return files;
}

// A site installs no React, and a site that has `@types/react` for another reason must get no React types from Vuesho.
// This repository installs no `@types/react`, so an import of it in a declaration resolves to nothing and no type check
// notices. This test reads the built declarations of every package of the workspace instead.
test("no published declaration imports React", () => {
  const found: string[] = [];
  for (const file of declarations()) {
    const { importedFiles, typeReferenceDirectives } = ts.preProcessFile(
      readFileSync(file, "utf8"),
      true,
      true,
    );
    for (const { fileName } of [...importedFiles, ...typeReferenceDirectives]) {
      if (/^react(-dom)?(\/|$)/.test(fileName)) {
        found.push(`${path.relative(packages, file)} imports "${fileName}"`);
      }
    }
  }
  expect(found).toEqual([]);
});

// `motion-v`, which the flux layout of `@vuesho/flux` imports, augments Vue's `HTMLAttributes` with its options once a program reads it.
// The declarations of the UI are emitted in one program with the flux layout, so a type made from `HTMLAttributes`, like
// the default of a prop named as one of those options, can name `motion-v`, and give a site that imports that module
// the options of `motion-v` on every element.
test("only the declarations of the flux layout name `motion-v`", () => {
  const flux = path.join("ui", "layouts", "flux") + path.sep;
  const found = declarations()
    .filter((file) => !file.includes(flux) && /["']motion-v["']/.test(readFileSync(file, "utf8")))
    .map((file) => path.relative(packages, file));
  expect(found).toEqual([]);
});
