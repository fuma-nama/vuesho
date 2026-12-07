import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { toPosix } from "./imports";

export const GITHUB_FILES = "https://raw.githubusercontent.com";

export interface SourceList {
  files: Record<string, Record<string, string>>;
  exports: Record<string, string>;
}

export interface PackageSources {
  files: ReadonlyMap<string, ReadonlyMap<string, string>>;
  exports: ReadonlyMap<string, string>;
  subpaths: ReadonlyMap<string, string>;
  read(file: string): Promise<Buffer>;
}

interface Repository {
  name: string;
  version: string;
  repo: string;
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
