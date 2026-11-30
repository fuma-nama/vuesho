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

// TypeScript's errors of a name or a module that doesn't resolve: `Cannot find name` (2304, and 2552 with a guess),
// `Cannot find module` (2307), `Cannot find namespace` (2503), and an export a module doesn't have (2305, 2694, 2724).
const UNRESOLVED = new Set([2304, 2305, 2307, 2503, 2552, 2694, 2724]);

// A declaration that uses a name it neither declares nor imports gives a site an error type, which accepts anything, even
// with `skipLibCheck`, under which TypeScript reports nothing of a declaration. The program reads the declarations of
// `exports` of each package, as a site's does, and reports only the names in the packages' own declarations: the other
// errors of a declaration, like those of the types of Vue it spells out, and the errors of the dependencies, change no
// type.
test("every name in a published declaration resolves", () => {
  const entries: string[] = [];
  for (const name of readdirSync(packages)) {
    const manifest = path.join(packages, name, "package.json");
    if (!existsSync(manifest)) continue;
    const { exports = {} } = JSON.parse(readFileSync(manifest, "utf8")) as {
      exports?: Record<string, string>;
    };
    for (const file of Object.values(exports)) {
      const types = path.join(packages, name, file.replace(/\.js$/, ".d.ts"));
      if (/^\.\/dist\/.+\.js$/.test(file) && existsSync(types)) entries.push(types);
    }
  }

  const own = new Set(declarations());
  const program = ts.createProgram(entries, {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    strict: true,
    noEmit: true,
  });

  const unresolved = ts
    .getPreEmitDiagnostics(program)
    .filter(
      ({ file, code }) => file && UNRESOLVED.has(code) && own.has(path.resolve(file.fileName)),
    )
    .map(({ file, start = 0, messageText }) => {
      const { line } = file!.getLineAndCharacterOfPosition(start);
      const message = ts.flattenDiagnosticMessageText(messageText, " ");
      return `${path.relative(packages, file!.fileName)}:${line + 1}: ${message}`;
    });
  expect(unresolved).toEqual([]);
});
