import path from "node:path";
import { getFolderParams, getStaticParams, isDynamicPath, type Params } from "fumadocs-core/source";
import { VueshoError } from "./error";
import type { SourceFile } from "./types";

type MetaFile = Extract<SourceFile, { type: "meta" }>;

const resolved = new WeakMap<SourceFile, { key: string; file: SourceFile }>();

const withoutExtension = (file: string) => file.slice(0, -path.extname(file).length);

/**
 * Runs `dataAt` of the meta files of dynamic folders at the params that the pages under each folder fill, as
 * `getFolderParams()` of Fumadocs lists them, since the loader reads the data of a folder synchronously while a source
 * can give it asynchronously, like a `meta.ts` whose schema validates asynchronously.
 */
export async function resolveFolderData(files: SourceFile[]): Promise<SourceFile[]> {
  const metas = files.filter(
    (file): file is MetaFile => file.type === "meta" && !!file.dataAt && isDynamicPath(file.path),
  );
  if (metas.length === 0) return files;

  const lists = new Map<string, Params[] | undefined>();
  for (const file of files) {
    if (file.type === "meta") lists.set(withoutExtension(file.path), file.data.staticParams);
  }

  const pages: [string, Params[] | undefined][] = [];
  for (const file of files) {
    if (file.type !== "page" || !isDynamicPath(file.path)) continue;

    try {
      pages.push([
        file.path,
        getStaticParams(file.path, {
          staticParams: file.data.staticParams,
          readStaticParams: (key) => lists.get(key),
        }),
      ]);
    } catch {
      // The loader fails on the page, naming it.
    }
  }

  const folders = getFolderParams(pages);
  const runs = new Map<SourceFile, Promise<SourceFile>>();

  for (const meta of metas) {
    const list = folders.get(path.posix.dirname(meta.path)) ?? [];
    const key = JSON.stringify(list);
    const known = resolved.get(meta);
    if (known?.key === key) continue;

    runs.set(meta, readFolderData(meta, list, key));
  }

  return Promise.all(
    files.map(async (file) => (await runs.get(file)) ?? resolved.get(file)?.file ?? file),
  );
}

async function readFolderData(meta: MetaFile, list: Params[], key: string): Promise<SourceFile> {
  const table = new Map<string, MetaFile["data"]>();
  await Promise.all(
    list.map(async (params) => table.set(JSON.stringify(params), await meta.dataAt!(params))),
  );

  const file: MetaFile = {
    ...meta,
    dataAt(params) {
      const data = table.get(JSON.stringify(params));
      if (data) return data;
      throw new VueshoError(
        `${meta.absolutePath ?? meta.path} has no data at the params ${JSON.stringify(params)}, which no page under its folder fills.`,
      );
    },
  };
  resolved.set(meta, { key, file });

  return file;
}
