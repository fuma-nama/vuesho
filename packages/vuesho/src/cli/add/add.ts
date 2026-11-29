import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createPageEnv } from "../../markdown/env";
import { createSyntaxParser, parseLang, readSfcBlock } from "../../markdown/syntax";
import {
  IMPORTING_FILE,
  isInside,
  getRelativeSpecifier,
  readImports,
  readScriptImports,
  replaceImports,
  toPosix,
  type Import,
} from "./imports";
import {
  getCopyDir,
  listFiles,
  listModuleFiles,
  getPackageSources,
  listModules,
  VUESHO_PACKAGE,
  type Project,
  readManifest,
  findSpecifier,
  findThemeCopy,
  getUiSourceDir,
  findModule,
  resolveSource,
} from "./project";
import { type SlotUse, readSlotUse } from "./slot-use";

interface AddResult {
  written: string[];
  /** Files that already existed and were kept. */
  skipped: string[];
  /** Files of the project and earlier copies that now import a copy instead of the package. */
  relinked: string[];
  /** The private modules of the package that the copies import, which came with them. */
  along: Set<string>;
  /** Packages the copies import that the project doesn't depend on, with the range the UI is written for. */
  missing: Record<string, string>;
  /**
   * The copied modules that no other file of the project imports, so the site doesn't use them yet, with what makes it
   * use each: the slots of the theme that a copy of a slot of a layout fills, or the modules of the package whose copy
   * would import it, and whether it holds components that the pages of the package's sites use by name, which a page
   * uses from the site's folder of components instead.
   */
  unused: Record<string, SlotUse | { importedBy: string[]; markdownComponents: boolean }>;
}

let pageParser: ReturnType<typeof createSyntaxParser> | undefined;

/**
 * The imports of a file of the project or of a copy: those of a script or a Vue component, and those of the `<script>`
 * blocks of a Markdown page, which its compile finds the same way, so an import in a code fence is an example.
 */
function readFileImports(file: string, code: string): Import[] {
  if (!file.endsWith(".md")) return readImports(file, code);

  pageParser ??= createSyntaxParser();
  const env = createPageEnv(file);
  const imports: Import[] = [];
  for (const token of pageParser.parse(code, env)) {
    const found = readSfcBlock(token, env.source!);
    if (!found || found.block.kind === "style") continue;

    const filename = `${file}.${parseLang(found.block.attrs) ?? "js"}`;
    imports.push(...readScriptImports(filename, found.block.content, found.contentOffset));
  }
  return imports;
}

/**
 * Copies modules of the UI into a project. A copy imports the public modules of the package by name, and brings the
 * private ones it imports, and every file of the project, the copies included, then imports the project's copies
 * instead of the package.
 */
export async function add(
  project: Project,
  modules: string[],
  options: { overwrite?: boolean } = {},
): Promise<AddResult> {
  const known = listModules(project);
  const from = project.packageName === VUESHO_PACKAGE ? "" : ` --from ${project.packageName}`;
  for (const module of modules) {
    if (!known.has(module)) {
      throw new Error(
        `"${module}" is not a module of the UI of ${project.packageName}. Run \`npx vuesho add${from}\` to see them.`,
      );
    }
  }

  // The code of the files of the project, and of the copies, which `--dir` can put outside of it.
  const files = new Map<string, string>();
  for (const dir of [project.root, project.uiDir]) {
    if (!existsSync(dir)) continue;
    for (const file of listFiles(dir)) {
      if (IMPORTING_FILE.test(file) && !files.has(file))
        files.set(file, readFileSync(file, "utf8"));
    }
  }

  // Every file is read before a copy is written, so one that can't be read leaves the project as it was.
  const imports = new Map<string, Import[]>();
  for (const [file, code] of files) imports.set(file, readFileImports(file, code));

  const result: AddResult = {
    written: [],
    skipped: [],
    relinked: [],
    along: new Set(),
    missing: {},
    unused: {},
  };

  // Every copy is made before one is written, so a module that can't be copied leaves the project as it was. A file
  // that exists is kept, as `undefined`.
  const sources = getPackageSources(project);
  // Where each file goes: those of the modules named, and those of the private modules a copy imports, each at its
  // path in the UI. The loop below adds to it, and a `Map` visits what is added while it iterates.
  const targets = new Map<string, string>();
  const addModule = (module: string, source: string) => {
    const dir = getModuleCopyDir(project, module, source);
    for (const file of listModuleFiles(project, source)) {
      if (!targets.has(file)) targets.set(file, path.join(dir, path.relative(source, file)));
    }
  };
  for (const module of modules) addModule(module, known.get(module)!);

  // Where the modules that came along go, whose imports don't make a copy used.
  const alongDirs: string[] = [];
  const copies = new Map<string, string | Buffer | undefined>();
  for (const [file, target] of targets) {
    if (copies.has(target)) continue;

    if (existsSync(target) && !options.overwrite) {
      copies.set(target, undefined);
      continue;
    }
    const content = await sources.read(file);
    if (!IMPORTING_FILE.test(file)) {
      copies.set(target, content);
      continue;
    }

    // An import of another copied file names its copy, an import of a public module of the package names it, and an
    // import of a private one brings its module along.
    const code = content.toString("utf8");
    const copy = replaceImports(code, readFileImports(file, code), (specifier) => {
      if (!specifier.startsWith(".")) return;

      const imported = sources.files.get(file)?.get(specifier);
      if (!imported) {
        throw new Error(
          `${toPosix(path.relative(project.packageDir, file))} imports "${specifier}", which \`dist/ui-sources.json\` of ${project.packageName} doesn't list: build ${project.packageName} again.`,
        );
      }
      if (!targets.has(imported)) {
        const name = findSpecifier(project, imported);
        if (name) return name;

        const owner = findModule(project, imported);
        if (!owner) {
          throw new Error(
            `${toPosix(path.relative(project.packageDir, file))} imports "${specifier}", which is no source file of a module of the UI of ${project.packageName}, so a copy can't bring it.`,
          );
        }
        addModule(owner.name, owner.source);
        result.along.add(owner.name);
        alongDirs.push(getModuleCopyDir(project, owner.name, owner.source));
      }

      // The specifier keeps what it leaves out of the name of the file, like its extension or the `index` of a folder,
      // and two files that move together, like those of a folder, keep their specifier as it is.
      const importedCopy = targets.get(imported)!;
      const left = imported.slice(path.resolve(path.dirname(file), specifier).length);
      const to = importedCopy.endsWith(left)
        ? importedCopy.slice(0, importedCopy.length - left.length)
        : importedCopy;
      return path.resolve(path.dirname(target), specifier) === to
        ? undefined
        : getRelativeSpecifier(target, to);
    });
    copies.set(target, copy);
  }

  for (const [target, content] of copies) {
    if (content === undefined) {
      result.skipped.push(target);
      continue;
    }

    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
    result.written.push(target);
    if (typeof content === "string") {
      files.set(target, content);
      imports.set(target, readFileImports(target, content));
    }
  }

  // Every file of the project now imports the project's copies, and a copy takes effect once a file outside it does,
  // other than one of the modules that came with the copies. A copy is named by its folder, or by its script without
  // the extension, as TypeScript imports it.
  const copied = new Map<string, string>();
  for (const module of modules) {
    const copy = getModuleCopyDir(project, module, known.get(module)!);
    copied.set(module, copy.endsWith(".ts") ? copy.slice(0, -".ts".length) : copy);
  }
  const unused = new Set(copied.keys());
  const written = new Set(result.written);

  // A specifier names the project's copy of what it imports: a module of the UI of any package, or a file of the theme,
  // which `vuesho` exports by other names, like `vuesho/theme/default` and `vuesho/layouts/notebook`. A script is named
  // without its extension, and a folder without its `index.ts`, as TypeScript imports them.
  // The copies of the theme by specifier, since many files import the same, like `vuesho/client`.
  const themeCopies = new Map<string, string | undefined>();

  for (const [file, code] of files) {
    const next = replaceImports(code, imports.get(file)!, (specifier) => {
      const ui = UI_MODULE_SPECIFIER.exec(specifier);
      if (ui) {
        const dir = getCopyDir(project, ui[1]!, ui[2] ?? "");
        const hasCopy = existsSync(path.join(dir, "index.ts")) || existsSync(`${dir}.ts`);
        return hasCopy ? getRelativeSpecifier(file, dir) : undefined;
      }

      if (!themeCopies.has(specifier))
        themeCopies.set(specifier, findThemeCopy(project, specifier));
      const copy = themeCopies.get(specifier);
      return copy && getRelativeSpecifier(file, copy);
    });
    if (next !== code) {
      writeFileSync(file, next);
      files.set(file, next);
      imports.set(file, readFileImports(file, next));
      if (!written.has(file)) result.relinked.push(file);
    }

    if (alongDirs.some((dir) => isInside(file, dir))) continue;
    for (const { specifier } of imports.get(file)!) {
      if (!specifier.startsWith(".")) continue;

      const target = path.resolve(path.dirname(file), specifier);
      for (const [module, copy] of copied) {
        if (isInside(target, copy) && !isInside(file, copy)) unused.delete(module);
      }
    }
  }

  // A copy is source of the project, so a dependency of the package that it imports becomes one of the project.
  const own = readManifest(project.root);
  const ofPackage = readManifest(project.packageDir);
  for (const file of result.written) {
    for (const { specifier } of imports.get(file) ?? []) {
      if (/^(\.|node:|virtual:)/.test(specifier)) continue;

      const name = specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");
      const has =
        own.dependencies?.[name] ?? own.devDependencies?.[name] ?? own.peerDependencies?.[name];
      if (name === VUESHO_PACKAGE || name === project.packageName || has) continue;

      // The range is the package's own, not the version installed for it, so the package manager resolves the
      // project's dependency to the copy it installed for the package, and keeps them one copy through an upgrade of
      // the package whose range that copy still satisfies. A page then has one copy of a package whose modules hold
      // state, like Reka UI.
      const range =
        ofPackage.dependencies?.[name] ??
        ofPackage.peerDependencies?.[name] ??
        ofPackage.devDependencies?.[name];
      // Without a range, it is a type-only or optional import that the package doesn't ship, so nothing to install.
      if (range) result.missing[name] = range;
    }
  }

  // The module of the components that the pages use by name, which `vuesho/components` is.
  const builtInComponents = resolveSource(project, `${project.packageName}/components`);
  const importsFrom = (file: string, source: string) => {
    for (const imported of sources.files.get(file)?.values() ?? []) {
      if (isInside(imported, source)) return true;
    }
    return false;
  };

  for (const module of unused) {
    const slotUse = readSlotUse(project, module);
    if (slotUse) {
      result.unused[module] = slotUse;
      continue;
    }

    // The modules of the package whose copy would import the copy: those with a file outside the module that imports
    // it. The modules inside it don't count, since its copy has them, and a module that came along is copied already.
    const source = known.get(module)!;
    const importing = new Set<string>();
    for (const file of sources.files.keys()) {
      if (isInside(file, source) || !importsFrom(file, source)) continue;
      for (const [other, dir] of known) {
        if (!result.along.has(other) && isInside(file, dir)) importing.add(other);
      }
    }
    const importedBy: string[] = [];
    for (const other of known.keys()) {
      if (importing.has(other)) importedBy.push(other);
    }
    const markdownComponents =
      builtInComponents !== undefined && importsFrom(builtInComponents, source);
    result.unused[module] = { importedBy, markdownComponents };
  }

  return result;
}

/**
 * Where the project has its copy of a module of the package: a module of the UI at its path in the UI, by its folder or
 * its script, and the theme at its name.
 */
function getModuleCopyDir(project: Project, module: string, source: string): string {
  const ui = getUiSourceDir(project);
  const modulePath = isInside(source, ui) ? path.relative(ui, source) : module;

  return getCopyDir(project, project.packageName, modulePath);
}

/**
 * Splits the specifier of a module of a package's UI, like `@vuesho/openapi/ui/operation`, or of the UI as one module,
 * like `@vuesho/ai/ui`, into the package and the module's path in the UI. A package name doesn't start with `.` or `/`,
 * so a path never matches.
 */
const UI_MODULE_SPECIFIER = /^((?:@[^/]+\/)?[^./][^/]*)\/ui(?:\/(.+))?$/;
