import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  CHATS,
  generateConfigFile,
  generateContentFiles,
  generateHomePage,
  listDependencies,
  DOCS_URL,
  listEnvKeys,
  generateProjectFiles,
  SERVICES,
  generateThemeFile,
  type AIChat,
  type Service,
  type Linter,
  type Search,
  type SiteChoices,
} from "./files";
import { initGit, installDependencies } from "./install";
import { detectPackageManager, type PackageManager } from "./package-manager";
import { hasFiles, resolveTarget, getRunCommand, SITE_DIR } from "./target";

export interface CreateOptions {
  /**
   * The folder of the new site. A folder with a `package.json` is a project, which gets the site in its folder `docs`,
   * or, at the root of a workspace, a package of its own in `docs`.
   */
  dir: string;
  /** The search: the built-in one, or a hosted service. @defaultValue "default" */
  search?: Search;
  /** The provider of the AI chat. Without it, the site has no chat. */
  aiChat?: AIChat;
  /** The linter and formatter of a new project. */
  linter?: Linter;
  /** Two languages, `en` and `cn`, with a page in each. @defaultValue false */
  i18n?: boolean;
  /** Install the dependencies. @defaultValue false */
  install?: boolean;
  /** Create a git repository with a first commit, for a new project outside a repository. @defaultValue false */
  git?: boolean;
  /** Write into a folder that has files, and replace the files of the site that exist. @defaultValue false */
  force?: boolean;
  /** The package manager that installs. @defaultValue the one of the project, or the one that runs the command */
  packageManager?: PackageManager;
  /** Receives the progress and the next steps. @defaultValue `console.log` */
  log?: (message: string) => void;
}

/** What `scaffold()` did, for the next steps that the command prints. */
interface Scaffolded {
  /** The commands to run next, from the current folder. */
  steps: string[];
  notes: string[];
  /** The script that starts the dev server, run in `cwd`, like `docs:dev` in a project. */
  dev: { script: string; cwd: string };
  /** Why the install failed, when it did: the site is written, and the steps install it. */
  installError?: Error;
}

/** Writes each file, keeping those that exist unless `force` is set, and returns the paths of the kept ones. */
async function writeFiles(root: string, files: Record<string, string>, force: boolean) {
  const kept: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    if (!force && existsSync(file)) {
      kept.push(file);
      continue;
    }
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }

  return kept;
}

/** Writes the site, then installs it and creates its repository when asked. */
export async function scaffold(options: CreateOptions): Promise<Scaffolded> {
  const { force = false } = options;
  const target = resolveTarget(options.dir);
  const cwd = target.project ?? target.root;
  const packageManager = options.packageManager ?? detectPackageManager(cwd);
  const choices: SiteChoices = {
    name: target.name,
    search: options.search ?? "default",
    aiChat: options.aiChat,
    i18n: options.i18n ?? false,
  };

  if (!force && hasFiles(target)) {
    throw new Error(`${target.root} has files: pass \`force\` to write the site into it.`);
  }

  const contentDir = path.relative(cwd, path.join(target.root, "content")) || "content";
  const site: Record<string, string> = {
    "vuesho.config.ts": generateConfigFile(choices),
    ...generateContentFiles(choices.i18n, contentDir.split(path.sep).join("/")),
    "src/pages/index.vue": generateHomePage(choices.i18n),
  };
  const theme = generateThemeFile(choices);
  if (theme) site["src/theme.ts"] = theme;

  const keys = listEnvKeys(choices);
  if (keys.length > 0) site[".env.local"] = keys.map((key) => `${key}=\n`).join("");

  const notes: string[] = [];
  let kept: string[];
  if (target.kind === "existing") {
    kept = await writeFiles(target.root, site, force);

    // The scripts and the dependencies of the site join those of the project, which keeps what it has.
    const own = target.manifest;
    const scripts = { ...own.scripts };
    for (const command of ["dev", "build", "preview"]) {
      const name = `${SITE_DIR}:${command}`;
      if (name in scripts) notes.push(`Kept the script \`${name}\` of package.json, which exists.`);
      else scripts[name] = `vuesho ${command} ${SITE_DIR}`;
    }

    /** A field of dependencies with the ranges of the packages the project depends on in neither field. */
    const addMissingRanges = (
      field: Record<string, string> | undefined,
      ranges: Record<string, string>,
    ) => {
      const out = { ...field };
      for (const [name, range] of Object.entries(ranges)) {
        const has = name in (own.dependencies ?? {}) || name in (own.devDependencies ?? {});
        if (!has) out[name] = range;
      }
      return Object.keys(out).length > 0 ? out : undefined;
    };
    const { dependencies, devDependencies } = listDependencies(choices, undefined, false);
    const manifest = {
      ...own,
      scripts,
      dependencies: addMissingRanges(own.dependencies, dependencies),
      devDependencies: addMissingRanges(own.devDependencies, devDependencies),
    };
    await writeFile(
      path.join(target.project, "package.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );

    // The entries of `.gitignore` that it lacks.
    const ignored = keys.length > 0 ? [".output", ".env.local"] : [".output"];
    const gitignore = path.join(target.project, ".gitignore");
    const current = existsSync(gitignore) ? await readFile(gitignore, "utf8") : "";
    const present = new Set(current.split(/\r?\n/).map((line) => line.trim()));
    const missing = ignored.filter((line) => !present.has(line));
    if (missing.length > 0) {
      const separator = current === "" || current.endsWith("\n") ? "" : "\n";
      await writeFile(gitignore, `${current}${separator}${missing.join("\n")}\n`);
    }
  } else {
    // A new project has a name of npm from the name of its folder.
    let packageName = SITE_DIR;
    if (target.kind !== "package") {
      const name = target.name.trim().toLowerCase();
      packageName = name.replace(/[^a-z0-9._-]+/g, "-").replace(/^[-._]+|-+$/g, "") || "docs";
    }

    kept = await writeFiles(
      target.root,
      { ...site, ...generateProjectFiles(choices, packageName, packageManager, options.linter) },
      force,
    );
  }

  for (const file of kept) {
    notes.push(
      `Kept ${path.relative(process.cwd(), file)}, which exists: pass \`--force\` to replace it.`,
    );
  }
  options.log?.(`Wrote the site to ${path.relative(process.cwd(), target.root) || "."}`);

  if (target.kind === "package" && !target.listed) {
    notes.push(
      `List \`${SITE_DIR}\` in the packages of your workspace, then install the dependencies.`,
    );
  }

  let installError: Error | undefined;
  if (options.install) {
    options.log?.(`Installing the dependencies with ${packageManager}`);
    try {
      await installDependencies(packageManager, cwd);
    } catch (error) {
      installError = error as Error;
    }
  }

  if (options.git && target.kind === "new" && (await initGit(target.root))) {
    options.log?.("Created a git repository");
  }

  const dev =
    target.kind === "existing"
      ? { script: `${SITE_DIR}:dev`, cwd: target.project }
      : { script: "dev", cwd: target.root };
  const steps: string[] = [];
  const relative = path.relative(process.cwd(), dev.cwd);
  if (relative) steps.push(`cd ${relative}`);
  if (!options.install || installError) steps.push(`${packageManager} install`);
  steps.push(getRunCommand(packageManager, dev.script));

  // The notes of what the site still needs from its author.
  const formatPath = (file: string) => path.relative(process.cwd(), path.join(target.root, file));
  notes.push(
    `Write your pages in ${formatPath("content")}, and set the URL and the repository of the site in ${formatPath("vuesho.config.ts")}.`,
  );

  if (choices.search !== "default") {
    const { label, serverEnv }: Service = SERVICES[choices.search];
    notes.push(
      `Replace the IDs of ${label} in ${formatPath("vuesho.config.ts")}, and set its write key in ${formatPath(".env.local")}, so each build fills the index.`,
    );
    if (serverEnv) {
      notes.push(
        `${label} searches on the server: set ${serverEnv} on the platform of the server too, which reads no .env file (${DOCS_URL}/deploying).`,
      );
    }
  }

  if (choices.aiChat) {
    notes.push(
      `Set the API key of ${CHATS[choices.aiChat].name} in ${formatPath(".env.local")}. The chat answers on the server, so the site needs a server deployment (${DOCS_URL}/deploying).`,
    );
  }
  notes.push(`Docs: ${DOCS_URL}`);

  return { steps, notes, dev, installError };
}

/**
 * Creates a Vuesho site in a new folder, adds one to a project, or adds a package with one to a workspace, as
 * `npm create vuesho` does.
 */
export async function create(options: CreateOptions): Promise<void> {
  const log = options.log ?? console.log;
  const { steps, notes, installError } = await scaffold({ ...options, log });
  if (installError) throw installError;

  log(["Next steps:", ...steps.map((step) => `  ${step}`)].join("\n"));
  for (const note of notes) log(note);
}
