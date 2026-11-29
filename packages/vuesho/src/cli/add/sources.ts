// The sources that `vuesho add` copies, which the build of a package lists in `dist/ui-sources.json`
// (`sourcesBuild()` of `scripts/package.ts`). A package that has its sources in its folder, like one of a workspace or a
// linked checkout, gives them from there. A package installed from npm ships its build without them, so they are
// downloaded from its repository at the tag of its version, as Tegami tags a release (`<name>@<version>`,
// `plugins/git.js` of `tegami`).
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { toPosix } from "./imports";

/** Where a GitHub repository serves the files of a tag. */
export const GITHUB_FILES = "https://raw.githubusercontent.com";

/** `dist/ui-sources.json`, with the paths of files in `src`. */
export interface SourceList {
  /**
   * The files of `src/ui` and `src/theme`, and the scripts that `exports` names, each with the file that each of its
   * relative imports resolves to, as the bundler of the build resolved it.
   */
  files: Record<string, Record<string, string>>;
  /** The script of each subpath of `exports` that names one, like `{ "./ui/card": "ui/card/index.ts" }`. */
  exports: Record<string, string>;
}

/** The sources of a package, by absolute paths. */
export interface PackageSources {
  /** Each file of the list, with the file that each of its relative imports resolves to, by specifier. */
  files: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** The script that each subpath of `exports` names, like `./ui/card`. */
  exports: ReadonlyMap<string, string>;
  /** The subpath of `exports` that names each of those scripts. */
  subpaths: ReadonlyMap<string, string>;
  /** The content of a file. */
  read(file: string): Promise<Buffer>;
}

interface Repository {
  name: string;
  version: string;
  /** The repository on GitHub, as `<owner>/<repo>`. */
  repo: string;
  /** The folder of the package in the repository. */
  directory: string;
}

function readRepository(packageDir: string): Repository {
  const manifest = JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8"));
  const { name, version, repository } = manifest;
  const url: string | undefined = typeof repository === "string" ? repository : repository?.url;
  const repo = url && /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url)?.[1];
  if (!repo) {
    throw new Error(
      `${name} ${version} names no repository on GitHub in its package.json, where \`vuesho add\` downloads its sources: run it in a checkout of the package's repository, whose \`src/ui\` it reads.`,
    );
  }
  return { name, version, repo, directory: repository?.directory ?? "" };
}

/** Downloads a source file of the package at the tag of its version. */
async function download(
  packageDir: string,
  repository: Repository,
  filesUrl: string,
  file: string,
) {
  const { name, version, repo, directory } = repository;
  const tag = `${name}@${version}`;
  const at = path.posix.join(directory, toPosix(path.relative(packageDir, file)));
  const url = `${filesUrl}/${repo}/refs/tags/${tag}/${at}`;
  const fix = `\`vuesho add\` downloads the sources of ${name} ${version} from the tag ${tag} of github.com/${repo}. Run it online, or in a checkout of the repository at that tag, whose \`src/ui\` it reads.`;

  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`${url} can't be reached (${(error as Error).message}). ${fix}`, {
      cause: error,
    });
  }
  if (response.status === 404) {
    throw new Error(`${url} is not found: the tag ${tag} or the file is missing. ${fix}`);
  }
  if (!response.ok) throw new Error(`${url} answers ${response.status}. ${fix}`);
  return Buffer.from(await response.arrayBuffer());
}

/**
 * The sources of the package in `packageDir`, where `filesUrl` serves the files of a GitHub repository,
 * `raw.githubusercontent.com` by default. A package without a UI has none.
 */
export function readSources(packageDir: string, filesUrl = GITHUB_FILES): PackageSources {
  const src = path.join(packageDir, "src");
  const listFile = path.join(packageDir, "dist/ui-sources.json");
  if (!existsSync(listFile) && existsSync(path.join(src, "ui"))) {
    throw new Error(
      `${packageDir} has no \`dist/ui-sources.json\`, which its build writes for \`vuesho add\`: build the package first.`,
    );
  }
  const list: SourceList = existsSync(listFile)
    ? JSON.parse(readFileSync(listFile, "utf8"))
    : { files: {}, exports: {} };

  const files = new Map<string, Map<string, string>>();
  for (const [file, imports] of Object.entries(list.files)) {
    const resolved = new Map<string, string>();
    for (const [specifier, imported] of Object.entries(imports)) {
      resolved.set(specifier, path.join(src, imported));
    }
    files.set(path.join(src, file), resolved);
  }
  const exports = new Map<string, string>();
  const subpaths = new Map<string, string>();
  for (const [subpath, file] of Object.entries(list.exports)) {
    exports.set(subpath, path.join(src, file));
    subpaths.set(path.join(src, file), subpath);
  }

  let repository: Repository | undefined;
  return {
    files,
    exports,
    subpaths,
    read(file) {
      if (existsSync(file)) return readFile(file);
      repository ??= readRepository(packageDir);
      return download(packageDir, repository, filesUrl, file);
    },
  };
}
