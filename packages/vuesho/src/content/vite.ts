import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { exactRegex } from "@rolldown/pluginutils";
import { normalizePath, type FSWatcher, type Plugin } from "vite";
import { getErrorDetail, warn } from "../site/error";
import type { State } from "../vite/state";
import { DATA_QUERY } from "./collections";
import type { CollectionSchema, FrontmatterFields, StandardSchemaV1 } from "./schema";

const JSON_SCHEMAS = "node_modules/.vuesho/json-schema";

export const COLLECTIONS_ID = "#vuesho/collections";
/** The id of that module, without `#`, which Vite reads as the start of a hash. */
export const RESOLVED_COLLECTIONS_ID = "\0vuesho:collections";

export function collectionsPlugin(state: State) {
  const use = state.getProject;
  /**
   * The JSON Schemas serve editors only, so a schema that fails to convert, or a write that fails, warns.
   */
  async function refreshJsonSchemas() {
    const { root, config } = use();
    const collections = await config.getCollections();
    // A plugin that the build can't create fails where the site uses it, so the schemas leave out its fields.
    const fields: FrontmatterFields = await config.getBuildPlugins().then(
      ({ frontmatter }) => frontmatter,
      () => new Map(),
    );

    const options = { target: "draft-07", libraryOptions: { unrepresentable: "any" } } as const;
    const files = new Map<string, object>();

    for (const { key, pages, meta } of collections) {
      // A collection with pages and meta files gets `<key>.docs.json` and `<key>.meta.json`, another `<key>.json`.
      const groups: {
        schema: CollectionSchema<StandardSchemaV1>;
        file: string;
        ofPages: boolean;
      }[] = [];

      if (pages) {
        groups.push({
          schema: pages.schema,
          file: meta ? `${key}.docs.json` : `${key}.json`,
          ofPages: true,
        });
      }

      if (meta) {
        groups.push({
          schema: meta.schema,
          file: pages ? `${key}.meta.json` : `${key}.json`,
          ofPages: false,
        });
      }

      let failed = false;

      for (const { schema, file, ofPages } of groups) {
        try {
          // A schema that is a function of the file has no JSON Schema.
          const json =
            typeof schema === "function"
              ? undefined
              : schema["~standard"].jsonSchema?.input(options);
          if (!json) continue;

          if (ofPages) {
            const properties = { ...(json.properties as object) } as Record<string, unknown>;

            for (const [key, field] of fields) {
              const { $schema: _, ...own } =
                field.schema["~standard"].jsonSchema?.input(options) ?? {};
              properties[key] = own;
            }

            json.properties = properties;
          }

          files.set(file, json);
        } catch (error) {
          if (!failed) {
            warn(
              `The collection "${key}" has no JSON Schema for editors, since its schema fails to convert: ${getErrorDetail(error)}`,
            );
          }
          failed = true;
        }
      }
    }

    const dir = path.join(root, JSON_SCHEMAS);

    try {
      await rm(dir, { recursive: true, force: true });
      if (files.size === 0) return;
      await mkdir(dir, { recursive: true });

      for (const [file, json] of files) {
        await writeFile(path.join(dir, file), `${JSON.stringify(json, null, 2)}\n`);
      }
    } catch (error) {
      warn(
        `The JSON Schemas of the collections for editors fail to write to "${JSON_SCHEMAS}": ${getErrorDetail(error)}`,
      );
    }
  }

  /**
   * The files for editors and the type check: the JSON Schemas of the collections and the components of the pages,
   * which `vuesho prepare` writes too.
   */
  const writeEditorFiles = async () => {
    await Promise.all([refreshJsonSchemas(), state.components.write()]);
  };

  let started: Promise<void> | undefined;
  let watcher: FSWatcher | undefined;
  // The data modules by the folders their lists of params come from, which a file added or removed changes, like a page
  // that lists a value for the meta file in code of its folder.
  const folders = new Map<string, Set<string>>();

  const plugin: Plugin = {
    name: "vuesho:collections",
    enforce: "pre",
    configureServer(server) {
      watcher = server.watcher;
    },
    hotUpdate({ type, file, modules }) {
      if (type === "update") return;

      const updated = [...modules];

      for (const [folder, ids] of folders) {
        if (!file.startsWith(`${folder}/`)) continue;

        for (const id of ids) {
          const mod = this.environment.moduleGraph.getModuleById(id);
          if (mod) updated.push(mod);
        }
      }

      if (updated.length > modules.length) return updated;
    },
    async buildStart() {
      // The files are one output of the site, which each environment of a build starts with, so they are written once.
      // In development, a config that fails to evaluate fails where the site reads it, with its position.
      started ??= writeEditorFiles().catch((error: unknown) => {
        if (!use().isDev) throw error;
      });
      await started;
    },
    resolveId: {
      filter: { id: exactRegex(COLLECTIONS_ID) },
      handler: () => RESOLVED_COLLECTIONS_ID,
    },
    load: {
      filter: {
        id: [new RegExp(`[?&]${DATA_QUERY}(&|$)`), exactRegex(RESOLVED_COLLECTIONS_ID)],
      },
      async handler(id) {
        const { config } = use();
        // Both come from the evaluation of the config, so a change of a file it ran loads them again.
        for (const input of await config.listInputs()) this.addWatchFile(input);

        if (id === RESOLVED_COLLECTIONS_ID) {
          const entries: string[] = [];
          for (const { key, signature } of await config.getCollections()) {
            entries.push(
              `[${JSON.stringify(signature)}, () => (${await config.generateFilesCode(key)})]`,
            );
          }

          // The map is keyed by signature, so a run of the config that reuses this module still finds each collection,
          // like the second of the two reloads of Nitro's dev worker after an edit of a `?raw` import of the config.
          return `const collections = new Map([${entries.join(", ")}]);

export function getCollectionFiles(signature) {
  return collections.get(signature);
}
`;
        }

        const { code, dependencies, folders: read } = await config.loadDataModule(id);
        for (const dependency of dependencies) this.addWatchFile(dependency);

        // The dev server watches the files of the root, as Vite's `addWatchFile()` does for a file.
        const root = normalizePath(use().root);
        for (const ids of folders.values()) ids.delete(id);

        for (const folder of read) {
          let ids = folders.get(folder);
          if (!ids) {
            ids = new Set();
            folders.set(folder, ids);
            if (watcher && folder !== root && !folder.startsWith(`${root}/`)) watcher.add(folder);
          }

          ids.add(id);
        }

        return code;
      },
    },
  };

  return {
    plugin,
    /** Writes the files for the new evaluation, whose errors fail where the site reads it. */
    update: () => writeEditorFiles().catch(() => {}),
    writeEditorFiles,
  };
}
