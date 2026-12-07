export interface ComponentSource {
  from: string;
  export: string;
}

export type ComponentMap = ReadonlyMap<string, ComponentSource>;

export const PAGE_COMPONENTS_FILE = "node_modules/.vuesho/page-components.json";

export const COMPONENTS_DIR = "src/components/content";

export const generateComponentImports = (
  imports: Iterable<readonly [local: string, source: ComponentSource]>,
) =>
  Array.from(imports, ([local, { from, export: name }]) => {
    const binding = name === local ? name : `${name} as ${local}`;
    return `import { ${binding} } from ${JSON.stringify(from)};`;
  }).join("\n");
