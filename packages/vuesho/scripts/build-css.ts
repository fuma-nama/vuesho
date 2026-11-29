// Writes the stylesheets that the Vite plugin compiles for a site (`src/vite/stylesheet.ts`), after the build of the UI
// (`tsdown.config.ts`):
//
// - `dist/classes.css`: the classes of the UI, as `@source inline()`, except those of the layouts in `LAYOUTS`, and
//   `dist/classes/<layout>.css` for each of those, without the classes of `dist/classes.css`. `src/css/preset.css`
//   imports them all, and a site with Tailwind CSS that renders only some layouts imports `src/css/shared.css` and
//   theirs. The Vite plugin compiles the preset with the stylesheets of the site's plugins into one stylesheet of the
//   UI, `vuesho/style/ui.css`, in the default colors.
// - `dist/style/<preset>.css` for each color preset of `src/css/`: that stylesheet, then the preset compiled alone.
//   A preset sets the variables of the colors, which the utilities read, and adds rules of its own, so the utilities
//   compile once for every preset. Its variables are all written (`theme(static)`), since no utility of its own
//   compile reads them.
//
// A site that uses Tailwind CSS compiles the sources in `src/css/` itself.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { compile } from "tailwindcss";
import { writeClasses } from "../../../scripts/classes.ts";

/** The layouts whose classes are a list of their own. The docs layout's are in the shared list, since the default theme renders it. */
const LAYOUTS = ["notebook", "home", "glass", "spacious"];

/** Writes the stylesheets of the package in `dir`. */
export async function buildCss(dir: string): Promise<void> {
  const cssDir = path.join(dir, "src/css");
  const outDir = path.join(dir, "dist/style");
  const shared = new Set(
    await writeClasses(dir, ["{ui,theme}/**/*"], {
      ignore: LAYOUTS.map((layout) => `ui/layouts/${layout}/**/*`),
    }),
  );
  for (const layout of LAYOUTS) {
    await writeClasses(dir, [`ui/layouts/${layout}/**/*`], {
      file: `dist/classes/${layout}.css`,
      without: shared,
    });
  }

  const require = createRequire(path.join(dir, "package.json"));
  const loadStylesheet = async (id: string, base: string) => {
    const file = id.startsWith(".") ? path.resolve(base, id) : require.resolve(id);
    return { path: file, base: path.dirname(file), content: await readFile(file, "utf8") };
  };
  await mkdir(outDir, { recursive: true });
  for (const name of await readdir(cssDir)) {
    if (!name.endsWith(".css") || name === "preset.css" || name === "shared.css") continue;
    const input = `@import "tailwindcss/theme.css" layer(theme) theme(reference);\n@import "./${name}" theme(static);\n`;
    const compiler = await compile(input, { base: cssDir, loadStylesheet });
    await writeFile(
      path.join(outDir, name),
      `@import "vuesho/style/ui.css";\n${compiler.build([])}`,
    );
  }
}
