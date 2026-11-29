// Copied from `packages/openapi/src/utils/pages/preset-auto.ts` of Fumadocs at `fumadocs-openapi@12.6.7`.

// The paths of files in a source have `/` on every system.
import * as path from "node:path/posix";
import type {
  OperationOutput,
  OutputEntry,
  OutputGroup,
  PageOutput,
  PagesBuilder,
  PagesBuilderConfig,
  WebhookOutput,
} from "./builder";
import type { DistributiveOmit, TagObject } from "../types";
import { dereference } from "@vuesho/api-docs/json-schema";
import { getTagDisplayName } from "../document/schema";

interface OperationConfig extends BaseConfig {
  /** Generates a page per operation, the default. */
  per?: "operation";

  /**
   * Groups the output into folders, in `operation` mode only:
   * - `tag`: `{tag}/{file}`
   * - `route`: `{endpoint}/{method}`, which ignores the `name` option
   * - `none`: `{file}`
   * - a function that returns an entry's group name, which is the folder path
   *
   * @defaultValue 'none'
   */
  groupBy?:
    | "tag"
    | "route"
    | "none"
    | ((entry: DistributiveOmit<OperationOutput | WebhookOutput, "path">) => string);

  /** Names each output file. */
  name?: NameFn<OperationOutput | WebhookOutput> | NameFnOptions;
}

interface TagConfig extends BaseConfig {
  /**
   * Generates a page for each tag.
   */
  per: "tag";

  /** Names each output file. */
  name?: NameFn<PageOutput> | NameFnOptions;
}

interface SchemaConfig extends BaseConfig {
  /**
   * Generates a page for each document.
   */
  per: "file";

  /** Names each output file. */
  name?: NameFn<PageOutput> | NameFnOptions;
}

export type SchemaToPagesOptions =
  | SchemaConfig
  | TagConfig
  | OperationConfig
  | ({
      per: "custom";
    } & PagesBuilderConfig);

type NameFn<
  Entry extends OperationOutput | WebhookOutput | PageOutput =
    | OperationOutput
    | WebhookOutput
    | PageOutput,
> = (this: PagesBuilder, output: DistributiveOmit<Entry, "path">) => string;

interface NameFnOptions {
  /**
   * How an operation is named: `v2` names it after its `operationId` when it has one, and `v1` after its path and
   * method.
   *
   * @defaultValue v2
   */
  algorithm?: "v2" | "v1";
}

interface BaseConfig {
  /** Turns names into file names. By default, it only escapes whitespace and uppercase English letters. */
  slugify?: (name: string) => string;
}

export function createAutoPreset(options: SchemaToPagesOptions): PagesBuilderConfig {
  if (options.per === "custom") return options;
  const {
    slugify = (s) => {
      return s.replace(/\s+/g, "-").toLowerCase();
    },
  } = options;
  let nameFn: NameFn;

  if (typeof options.name === "function") {
    nameFn = options.name as NameFn;
  } else {
    const { algorithm = "v2" } = options.name ?? {};

    nameFn = function (result) {
      if (result.type === "page") {
        if (result.tag) return slugify(result.tag.name!);
        // The ID of a document is already the name of its file, without the extension, and may hold a `.`.
        return result.schemaId;
      }

      if (result.type === "operation") {
        // A path item can be a reference, like one of another file.
        const operation = dereference(this.document.paths![result.item.path])![result.item.method]!;

        if (algorithm === "v2" && operation.operationId) {
          return operation.operationId;
        }

        return path.join(
          this.routePathToFilePath(result.item.path),
          result.item.method.toLowerCase(),
        );
      }

      const hook = dereference(this.document.webhooks![result.item.name])[result.item.method]!;

      if (algorithm === "v2" && hook.operationId) {
        return hook.operationId;
      }

      return slugify(result.item.name);
    };
  }

  return {
    toPages(builder) {
      const doc = builder.document;
      const items = builder.extract();

      if (options.per === "file") {
        const entry: PageOutput = {
          type: "page",
          schemaId: builder.id,
          path: "",
          info: {
            title: doc.info?.title ?? "Unknown",
            description: doc.info?.description,
          },
          ...items,
        };
        entry.path = `${nameFn.call(builder, entry)}.md`;
        builder.create(entry);
        return;
      }

      const root: OutputEntry[] = [];
      const groups = new Map<string, OutputGroup>();
      const tags = new Map<string, TagObject>();
      // Since OpenAPI 3.2, a tag with a `kind` other than `nav` isn't for navigation.
      const hidden = new Set<string>();
      for (const tag of doc.tags ?? []) {
        if (!tag.name) continue;
        tags.set(tag.name, tag);
        if (tag.kind && tag.kind !== "nav") hidden.add(tag.name);
      }
      let warnedUntagged = false;

      /** An operation without navigation tags goes under `unknown`. */
      function navTags(names: string[] = []): string[] {
        const out: string[] = [];
        for (const name of names) {
          if (!hidden.has(name) && !out.includes(name)) out.push(name);
        }
        if (out.length > 0) return out;

        if (!warnedUntagged) {
          warnedUntagged = true;
          console.warn(
            '[Vuesho] Some operations have no tags, so they are grouped under "unknown".',
          );
        }
        return ["unknown"];
      }

      /** The folder of a tag is nested in the folder of its `parent`. */
      function tagFolder(name: string, seen?: Set<string>): OutputGroup {
        let group = groups.get(name);
        if (group) return group;

        const tag = tags.get(name);
        let parent: OutputGroup | undefined;
        if (tag?.parent) {
          // `seen` guards against cyclic `parent` references, which OpenAPI forbids.
          (seen ??= new Set()).add(name);
          if (!seen.has(tag.parent)) parent = tagFolder(tag.parent, seen);
        }

        group = {
          type: "group",
          info: { title: getTagDisplayName(tag ?? { name }), description: tag?.description },
          tag,
          entries: [],
          schemaId: builder.id,
          path: path.join(parent?.path ?? "", slugify(name)),
        };
        groups.set(name, group);
        (parent?.entries ?? root).push(group);
        return group;
      }

      if (options.per === "tag") {
        // Declared tags come first.
        const pages = new Map<string, Pick<PageOutput, "operations" | "webhooks">>();
        const parents = new Set<string>();
        for (const [name, tag] of tags) {
          pages.set(name, { operations: [], webhooks: [] });
          if (tag.parent) parents.add(tag.parent);
        }
        function tagItems(name: string) {
          let out = pages.get(name);
          if (!out) pages.set(name, (out = { operations: [], webhooks: [] }));
          return out;
        }

        for (const item of items.operations) {
          for (const name of navTags(item.tags)) tagItems(name).operations.push(item);
        }
        for (const item of items.webhooks) {
          for (const name of navTags(item.tags)) tagItems(name).webhooks.push(item);
        }

        for (const [name, { operations, webhooks }] of pages) {
          if (operations.length === 0 && webhooks.length === 0) continue;
          const tag: TagObject = tags.get(name) ?? { name };
          const page: PageOutput = {
            type: "page",
            path: "",
            schemaId: builder.id,
            info: { title: getTagDisplayName(tag), description: tag.description },
            operations,
            webhooks,
            tag,
          };
          // A folder shadows the page next to it in `meta.json`, so the page goes inside the folder.
          const folder = parents.has(name) ? name : tag.parent;
          const group = folder ? tagFolder(folder) : undefined;
          page.path = path.join(group?.path ?? "", `${nameFn.call(builder, page)}.md`);
          (group?.entries ?? root).push(page);
        }
      } else {
        const { groupBy = "none" } = options;

        function ensureFolder(dir: string, title: string): OutputGroup {
          let group = groups.get(dir);
          if (!group) {
            group = {
              type: "group",
              info: { title },
              entries: [],
              schemaId: builder.id,
              path: dir,
            };
            groups.set(dir, group);
            root.push(group);
          }
          return group;
        }

        function add(
          entry: DistributiveOmit<OperationOutput | WebhookOutput, "path">,
          tagNames?: string[],
        ) {
          if (groupBy === "route") {
            const dir = builder.routePathToFilePath(
              entry.type === "operation" ? entry.item.path : entry.item.name,
            );
            const file = `${entry.item.method.toLowerCase()}.md`;
            ensureFolder(dir, dir).entries.push({ ...entry, path: path.join(dir, file) });
            return;
          }

          const file = `${nameFn.call(builder, entry)}.md`;
          if (groupBy === "tag") {
            for (const name of navTags(tagNames)) {
              const group = tagFolder(name);
              group.entries.push({ ...entry, path: path.join(group.path, file) });
            }
          } else if (typeof groupBy === "function") {
            const title = groupBy(entry);
            const dir = slugify(title);
            ensureFolder(dir, title).entries.push({ ...entry, path: path.join(dir, file) });
          } else {
            root.push({ ...entry, path: file });
          }
        }

        for (const item of items.operations) {
          const { pathItem, operation, displayName } = builder.fromExtractedOperation(item)!;
          add(
            {
              type: "operation",
              schemaId: builder.id,
              item,
              info: {
                title: displayName,
                description: operation.description ?? pathItem.description,
                deprecated: operation.deprecated,
              },
            },
            item.tags,
          );
        }

        for (const item of items.webhooks) {
          const { pathItem, operation, displayName } = builder.fromExtractedWebhook(item)!;
          add(
            {
              type: "webhook",
              schemaId: builder.id,
              item,
              info: {
                title: displayName,
                description: operation.description ?? pathItem.description,
                deprecated: operation.deprecated,
              },
            },
            item.tags,
          );
        }
      }

      for (const entry of root) builder.create(entry);
    },
  };
}
