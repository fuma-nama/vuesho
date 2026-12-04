import type { AppShape, Plugin } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import type { ChangelogEntry, ChangelogViews } from "./types";

type Packages = Record<string, { version: string }>;

export interface ChangelogPluginOptions<S = string> {
  /** The source keys that hold the changelog's pages. */
  source: S | readonly S[];
  /** The paths of the changelog's pages. */
  paths?: {
    /**
     * The path of the page of the changelog, or `false` for none.
     *
     * @defaultValue "/changelog"
     */
    index?: string | false;
  };
}

/**
 * Declares the view of the changelog, and `packages`, the field of the frontmatter of its pages with the released
 * packages.
 */
type ChangelogPluginTypes = {
  views: ChangelogViews;
  frontmatter: {
    /** The released packages, by name, with their version, as `changelogPages()` of Tegami writes them. */
    packages?: Packages;
  };
};

/** The packages of a release note's frontmatter, each with its version. */
function isPackages(value: unknown): value is Packages {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;

  for (const item of Object.values(value)) {
    if (typeof item !== "object" || item === null) return false;
    if (typeof (item as { version?: unknown }).version !== "string") return false;
  }

  return true;
}

const packagesDescription =
  "an object of the versions of packages, like `vuesho: { version: 1.0.0 }`";
const packagesJsonSchema = {
  type: "object",
  additionalProperties: {
    type: "object",
    properties: { version: { type: "string" } },
    required: ["version"],
  },
};

/**
 * `packages` of the frontmatter: its schema, which the site validates in the pages of every source, and `read()`, which
 * gives it from the data of a page.
 */
const packagesField = {
  schema: {
    "~standard": {
      version: 1,
      vendor: "@vuesho/changelog",
      validate: (value) =>
        isPackages(value)
          ? { value }
          : { issues: [{ message: `expected ${packagesDescription}` }] },
      jsonSchema: { input: () => packagesJsonSchema, output: () => packagesJsonSchema },
    },
  } satisfies StandardSchemaV1<unknown, Packages>,
  read: (page: { data: object }) => Reflect.get(page.data, "packages") as Packages | undefined,
};

/**
 * The release notes of the `source` keys on one page, in every language, which the theme of `@vuesho/changelog/theme`
 * renders as a timeline with filters.
 */
export function changelogPlugin<
  C extends AppShape = AppShape,
  const S extends C["source"] = C["source"],
>(options: ChangelogPluginOptions<S>): Plugin<C, ChangelogPluginTypes> {
  const indexPath = options.paths?.index ?? "/changelog";
  const source: readonly S[] = Array.isArray(options.source)
    ? options.source
    : [options.source as S];
  const isEntry = (page: C["page"]) => source.includes(page.type as S);

  return {
    name: "changelog",
    theme: "@vuesho/changelog/theme",
    stylesheet: "@vuesho/changelog/css/changelog.css",
    frontmatter: { packages: packagesField.schema },
    routes({ createView }) {
      if (indexPath === false) return;

      createView({
        path: indexPath,
        render: this.getContentRender(source),
        data: { title: "Changelog" },
        view: async ({ lang }) => {
          const pending: Promise<{ page: C["page"]; date?: Date }>[] = [];
          for (const page of this.getPages(lang)) {
            if (!isEntry(page)) continue;
            pending.push(this.getPageCreatedAt(page).then((date) => ({ page, date })));
          }

          // An entry without a date shows the time of the render, which the server gives, so the browser shows the same.
          const now = new Date();
          const sorted = await Promise.all(pending);
          sorted.sort((a, b) => (b.date ?? now).getTime() - (a.date ?? now).getTime());

          const entries = sorted.map(({ page, date }): ChangelogEntry => {
            const packages = Object.entries(packagesField.read(page) ?? {});
            const versions = packages.map(([name, { version }]) => ({ name, version }));
            versions.sort((a, b) => a.name.localeCompare(b.name));

            return {
              id: page.url,
              title: page.data.title ?? page.url,
              description: page.data.description,
              date: (date ?? now).toISOString(),
              versions,
              url: page.url,
            };
          });

          return { type: "changelog.index", props: { entries } };
        },
        // The content of each note, by the `id` of its entry.
        contentOf: ({ lang }) => {
          const pages: Record<string, C["page"]> = {};
          for (const page of this.getPages(lang)) {
            if (isEntry(page)) pages[page.url] = page;
          }

          return pages;
        },
      });
    },
  };
}
