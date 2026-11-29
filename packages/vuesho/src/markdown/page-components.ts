/** Where a component of the pages lives: a module, which a package exports or a file is, and its export. */
export interface ComponentSource {
  from: string;
  export: string;
}

/** The components of the pages of the site or of a collection, by name, as the build resolved them. */
export type ComponentMap = ReadonlyMap<string, ComponentSource>;

/**
 * The components of every page by name, which `vuesho prepare`, `vuesho dev` and `vuesho build` write for the type check,
 * since it can't run the config.
 */
export const PAGE_COMPONENTS_FILE = "node_modules/.vuesho/page-components.json";

/**
 * The site's folder of the components of the pages, from the root of the project. It holds only those, like
 * `components/content/` of Nuxt Content, so a component of the theme in `src/components/` never takes the name of one.
 */
export const COMPONENTS_DIR = "src/components/content";

/** The imports of components, by their local names. */
export const generateComponentImports = (
  imports: Iterable<readonly [local: string, source: ComponentSource]>,
) =>
  Array.from(imports, ([local, { from, export: name }]) => {
    const binding = name === local ? name : `${name} as ${local}`;
    return `import { ${binding} } from ${JSON.stringify(from)};`;
  }).join("\n");
