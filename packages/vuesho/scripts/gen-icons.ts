// Generates the module `src/ui/icons` of a package with the icons of Lucide that its UI and its theme import, so a site
// doesn't install the whole set. The package is this one, whose icons are a folder, or the folder given, like a package
// built on Vuesho, whose icons are a script, that reads the imports of Lucide of every file of its `src`. Each module
// holds its own renderer, so it imports nothing of `vuesho`.
//
//   node scripts/gen-icons.ts [folder of the package]
//
// Import an icon in the UI as Fumadocs UI does, `import { Star } from "@lucide/vue"`, then run this script. It rewrites
// the import to `src/ui/icons` and adds the icon there.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** The data of an icon that a module of Lucide exports: its name and its elements, each a tag and its attributes. */
interface IconData {
  name: string;
  node: [string, Record<string, string>][];
}

const PACKAGE = "@lucide/vue";
const own = fileURLToPath(new URL("..", import.meta.url));
const root = process.argv[2] ? path.resolve(process.argv[2]) : own;
const isCore = path.relative(own, root) === "";
const iconsDir = path.join(root, "src/ui/icons");
const iconsFile = isCore ? path.join(iconsDir, "index.ts") : `${iconsDir}.ts`;
const lucide = path.dirname(createRequire(import.meta.url).resolve(`${PACKAGE}/package.json`));
const { version }: { version: string } = JSON.parse(
  readFileSync(path.join(lucide, "package.json"), "utf8"),
);

/** The scripts and components of a folder of the package, without the generated icons. */
const sourcesOf = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.(vue|ts)$/.test(entry.name))
        .map((entry) => path.join(entry.parentPath, entry.name))
        .filter((file) => file !== iconsFile)
    : [];

const IMPORT = /import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g;
const used = new Set<string>();
// `vuesho` has modules that render any icon of Lucide by name, like the plugin of icons, so only its UI and theme count.
const scanned = isCore
  ? [...sourcesOf(path.join(root, "src/ui")), ...sourcesOf(path.join(root, "src/theme"))]
  : sourcesOf(path.join(root, "src"));
for (const file of scanned) {
  const code = readFileSync(file, "utf8");
  let relative = path.relative(path.dirname(file), iconsDir).split(path.sep).join("/");
  if (!relative.startsWith(".")) relative = `./${relative}`;

  const next = code.replace(IMPORT, (match, names: string, specifier: string) => {
    const isIcons =
      specifier === PACKAGE ||
      (specifier.startsWith(".") && path.resolve(path.dirname(file), specifier) === iconsDir);
    if (!isIcons) return match;
    for (const name of names.split(",")) {
      const [imported] = name.trim().split(/\s+as\s+/);
      if (imported && !imported.startsWith("type ")) used.add(imported);
    }
    return match.replace(`"${specifier}"`, `"${relative}"`);
  });
  if (next !== code) writeFileSync(file, next);
}

// Each export of Lucide names an icon file. No API of Lucide describes its build, but reading it is safe here: the
// script runs at dev time and its output is committed and reviewed, so a change of the build fails here or shows in
// the diff of `src/ui/icons`.
const files = new Map<string, string>();
const index = readFileSync(path.join(lucide, "dist/esm/lucide-vue.mjs"), "utf8");
for (const [, names, file] of index.matchAll(
  /export \{([^}]+)\} from '\.\/icons\/([\w-]+)\.mjs';/g,
)) {
  for (const [, name] of names!.matchAll(/default as (\w+)/g)) files.set(name!, file!);
}

const byFile = new Map<string, string[]>();
for (const name of [...used].sort()) {
  const file = files.get(name);
  if (!file) throw new Error(`"${name}" is not an icon of ${PACKAGE} ${version}.`);
  byFile.set(file, [...(byFile.get(file) ?? []), name]);
}

const lines: string[] = [];
for (const [file, names] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) {
  const { __iconData }: { __iconData: IconData } = await import(
    pathToFileURL(path.join(lucide, `dist/esm/icons/${file}.mjs`)).href
  );
  // The icon data of Lucide gives each element a `key` for React, which is dropped.
  const node = __iconData.node.map(([tag, attrs]) => [
    tag,
    Object.fromEntries(Object.entries(attrs).filter(([name]) => name !== "key")),
  ]);
  const [first, ...aliases] = names;
  lines.push(
    `export const ${first} = createIcon(${JSON.stringify(__iconData.name)}, ${JSON.stringify(node)});`,
  );
  if (aliases.length > 0) {
    lines.push(`export { ${aliases.map((alias) => `${first} as ${alias}`).join(", ")} };`);
  }
}

/**
 * What every generated module holds, unexported, before its icons: the component that renders an icon of Lucide as
 * `@lucide/vue` renders it at its defaults. Only the UI of the package renders the icons, so the component takes only
 * the prop the UI sets, and merges the other attributes, like a class, into the `<svg>`. Each module has its own, so it
 * imports nothing but Vue.
 */
const RENDERER = `import { h, mergeProps, type FunctionalComponent, type SVGAttributes } from "vue";

/** The elements of an icon, each a tag and its attributes. */
type IconNode = [tag: string, attrs: Record<string, string | number>][];

interface IconProps extends SVGAttributes {
  /** @defaultValue 2 */
  strokeWidth?: number | string;
}

/** Whether the attributes name the icon to assistive technology, which then doesn't hide it. */
const isLabelled = (attrs: Record<string, unknown>) =>
  Object.keys(attrs).some((key) => key.startsWith("aria-") || key === "role");

function createIcon(name: string, node: IconNode): FunctionalComponent<IconProps> {
  const Icon: FunctionalComponent<IconProps> = ({ strokeWidth = 2 }, { attrs }) =>
    h(
      "svg",
      mergeProps(
        {
          xmlns: "http://www.w3.org/2000/svg",
          width: 24,
          height: 24,
          fill: "none",
          stroke: "currentColor",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "stroke-width": strokeWidth,
          class: \`lucide lucide-\${name}\`,
          viewBox: "0 0 24 24",
          ...(!isLabelled(attrs) && { "aria-hidden": "true" }),
        },
        attrs,
      ),
      node.map(([tag, props]) => h(tag, props)),
    );
  Icon.props = ["strokeWidth"];
  // With the attributes merged above, none falls through again.
  Icon.inheritAttrs = false;
  return Icon;
}
`;

const header = isCore
  ? `// Generated by scripts/gen-icons.ts from ${PACKAGE} ${version} (ISC License, Lucide Contributors): the icons the UI
// uses. Don't edit it: import an icon in the UI and run the script.
${RENDERER}`
  : `// Generated by \`node packages/vuesho/scripts/gen-icons.ts ${path.relative(path.join(own, "../.."), root).split(path.sep).join("/")}\` from ${PACKAGE} ${version} (ISC License,
// Lucide Contributors): the icons the UI uses. Don't edit it: import an icon in the UI and run the script.
${RENDERER}`;
mkdirSync(path.dirname(iconsFile), { recursive: true });
writeFileSync(iconsFile, `${header}\n${lines.join("\n")}\n`);
console.log(`${used.size} names, ${byFile.size} icons`);
