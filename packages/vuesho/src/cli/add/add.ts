import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseSync } from "vite";
import { parse as parseSfc } from "vue/compiler-sfc";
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
  skipped: string[];
  relinked: string[];
  along: Set<string>;
  missing: Record<string, string>;
  unused: Record<string, SlotUse | { importedBy: string[]; markdownComponents: boolean }>;
}

let pageParser: ReturnType<typeof createSyntaxParser> | undefined;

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

const isPackageSpecifier = (specifier: string) => !/^(\.|node:|virtual:)/.test(specifier);

const getPackageName = (specifier: string) =>
  specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");

const TYPESCRIPT_6 = "@typescript/typescript6";

/**
 * Whether a component types its props or emits with a type it imports from a package, which Vue's SFC compiler resolves
 * with the JS API of TypeScript 6.
 */
function typesPropsFromPackage(file: string, code: string): boolean {
  const setup = parseSfc(code, { filename: file }).descriptor.scriptSetup;
  if (!setup || !/\bdefine(Props|Emits)\s*</.test(setup.content)) return false;

  const { module } = parseSync(`${file}.${setup.lang ?? "js"}`, setup.content);
  return module.staticImports.some(
    ({ moduleRequest, entries }) =>
      isPackageSpecifier(moduleRequest.value) && entries.some(({ isType }) => isType),
  );
}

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

  const files = new Map<string, string>();
  for (const dir of [project.root, project.uiDir]) {
    if (!existsSync(dir)) continue;
    for (const file of listFiles(dir)) {
      if (IMPORTING_FILE.test(file) && !files.has(file)) {
        files.set(file, readFileSync(file, "utf8"));
      }
    }
  }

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

  const sources = getPackageSources(project);
  const targets = new Map<string, string>();
  const addModule = (module: string, source: string) => {
    const dir = getModuleCopyDir(project, module, source);
    for (const file of listModuleFiles(project, source)) {
      if (!targets.has(file)) targets.set(file, path.join(dir, path.relative(source, file)));
    }
  };
  for (const module of modules) addModule(module, known.get(module)!);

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

      const importedCopy = targets.get(imported)!;
      const omittedSuffix = imported.slice(path.resolve(path.dirname(file), specifier).length);
      const copyAsImported = importedCopy.endsWith(omittedSuffix)
        ? importedCopy.slice(0, importedCopy.length - omittedSuffix.length)
        : importedCopy;
      return path.resolve(path.dirname(target), specifier) === copyAsImported
        ? undefined
        : getRelativeSpecifier(target, copyAsImported);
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

  const copied = new Map<string, string>();
  for (const module of modules) {
    const copy = getModuleCopyDir(project, module, known.get(module)!);
    copied.set(module, copy.endsWith(".ts") ? copy.slice(0, -".ts".length) : copy);
  }
  const unused = new Set(copied.keys());
  const written = new Set(result.written);

  const themeCopies = new Map<string, string | undefined>();

  for (const [file, code] of files) {
    const next = replaceImports(code, imports.get(file)!, (specifier) => {
      const ui = UI_MODULE_SPECIFIER.exec(specifier);
      if (ui) {
        const dir = getCopyDir(project, ui[1]!, ui[2] ?? "");
        const hasCopy = existsSync(path.join(dir, "index.ts")) || existsSync(`${dir}.ts`);
        return hasCopy ? getRelativeSpecifier(file, dir) : undefined;
      }

      if (!themeCopies.has(specifier)) {
        themeCopies.set(specifier, findThemeCopy(project, specifier));
      }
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

  const own = readManifest(project.root);
  const ofPackage = readManifest(project.packageDir);
  const has = (name: string) =>
    own.dependencies?.[name] ?? own.devDependencies?.[name] ?? own.peerDependencies?.[name];
  for (const file of result.written) {
    for (const { specifier } of imports.get(file) ?? []) {
      if (!isPackageSpecifier(specifier)) continue;

      const name = getPackageName(specifier);
      if (name === VUESHO_PACKAGE || name === project.packageName || has(name)) continue;

      const range =
        ofPackage.dependencies?.[name] ??
        ofPackage.peerDependencies?.[name] ??
        ofPackage.devDependencies?.[name];
      if (range) result.missing[name] = range;
    }

    const code = files.get(file);
    if (!file.endsWith(".vue") || code === undefined || has(TYPESCRIPT_6)) continue;
    if (typesPropsFromPackage(file, code)) {
      const vuesho = createRequire(import.meta.url).resolve(`${VUESHO_PACKAGE}/package.json`);
      result.missing[TYPESCRIPT_6] = readManifest(path.dirname(vuesho)).peerDependencies![
        TYPESCRIPT_6
      ]!;
    }
  }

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

function getModuleCopyDir(project: Project, module: string, source: string): string {
  const ui = getUiSourceDir(project);
  const modulePath = isInside(source, ui) ? path.relative(ui, source) : module;

  return getCopyDir(project, project.packageName, modulePath);
}

const UI_MODULE_SPECIFIER = /^((?:@[^/]+\/)?[^./][^/]*)\/ui(?:\/(.+))?$/;
