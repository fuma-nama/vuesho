import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  API,
  flattenDiagnosticMessage,
  ModuleKind,
  ModuleResolutionKind,
  ScriptTarget,
} from "typescript/sync";
import { expect, test } from "vitest";
import { listFiles } from "@vuesho/testing/cli";

const packages = fileURLToPath(new URL("../..", import.meta.url));

function declarations(): string[] {
  const files: string[] = [];
  for (const name of readdirSync(packages)) {
    const manifest = path.join(packages, name, "package.json");
    if (!existsSync(manifest)) continue;
    const { exports = {} } = JSON.parse(readFileSync(manifest, "utf8")) as {
      exports?: Record<string, string>;
    };
    if (!Object.values(exports).some((file) => file.startsWith("./dist/"))) continue;
    const found = listFiles(path.join(packages, name, "dist")).filter((file) =>
      /\.d\.[cm]?ts$/.test(file),
    );
    expect(found.length, `build ${name} first: pnpm build`).toBeGreaterThan(0);
    files.push(...found);
  }
  return files;
}

// The specifier of an import, an `import()` type, an export or a reference to types.
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*|\btypes=)["']([^"']+)["']/g;

test("no published declaration imports React", () => {
  const found: string[] = [];
  for (const file of declarations()) {
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(SPECIFIER)) {
      if (/^react(-dom)?(\/|$)/.test(specifier!)) {
        found.push(`${path.relative(packages, file)} imports "${specifier}"`);
      }
    }
  }
  expect(found).toEqual([]);
});

test("only the declarations of the flux layout name `motion-v`", () => {
  const flux = path.join("ui", "layouts", "flux") + path.sep;
  const found = declarations()
    .filter((file) => !file.includes(flux) && /["']motion-v["']/.test(readFileSync(file, "utf8")))
    .map((file) => path.relative(packages, file));
  expect(found).toEqual([]);
});

const UNRESOLVED = new Set([2304, 2305, 2307, 2503, 2552, 2694, 2724]);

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
  const api = new API();
  try {
    const snapshot = api.createSnapshot({
      createPrograms: [
        {
          rootFiles: entries,
          compilerOptions: {
            target: ScriptTarget.ES2023,
            module: ModuleKind.ESNext,
            moduleResolution: ModuleResolutionKind.Bundler,
            lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
            strict: true,
            noEmit: true,
          },
        },
      ],
    });
    const { program } = snapshot.getProject(snapshot.operation.createdPrograms[0]!.id)!;

    const unresolved: string[] = [];
    for (const diagnostic of program.getSemanticDiagnostics()) {
      const { fileName, startPosition, code } = diagnostic;
      if (!fileName || !UNRESOLVED.has(code) || !own.has(path.resolve(fileName))) continue;
      const message = flattenDiagnosticMessage(diagnostic, " ");
      unresolved.push(
        `${path.relative(packages, fileName)}:${startPosition!.line + 1}: ${message}`,
      );
    }
    expect(unresolved).toEqual([]);
  } finally {
    api.close();
  }
});
