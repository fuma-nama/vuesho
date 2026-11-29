// Writes `dist/classes.css` of a package with UI: the Tailwind CSS classes of its files, as `@source inline()`, which
// a site's stylesheet compiles. The build of each package runs it, through `packageBuild()` or a script of its own.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Scanner } from "@tailwindcss/oxide";

interface ClassesOptions {
  /** The file to write, from the package's folder. @defaultValue "dist/classes.css" */
  file?: string;
  /** Globs of files in `src` to leave out. */
  ignore?: string[];
  /** Classes to leave out, like those of another list that a stylesheet imports with this one. */
  without?: ReadonlySet<string>;
}

/** Writes the classes of the files that `patterns` match in `src` of the package in `dir`, and returns them. */
export async function writeClasses(
  dir: string,
  patterns: string[],
  { file = "dist/classes.css", ignore = [], without }: ClassesOptions = {},
): Promise<string[]> {
  const base = path.join(dir, "src");
  const scanner = new Scanner({
    sources: [
      ...patterns.map((pattern) => ({ base, pattern, negated: false })),
      ...ignore.map((pattern) => ({ base, pattern, negated: true })),
    ],
  });
  const classes = scanner.scan().filter((name) => !without?.has(name));
  const out = path.join(dir, file);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, `@source inline(${JSON.stringify(classes.join(" "))});\n`);
  return classes;
}
