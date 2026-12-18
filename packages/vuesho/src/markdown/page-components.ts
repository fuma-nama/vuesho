export interface ComponentSource {
  from: string;
  export: string;
}

export type ComponentMap = ReadonlyMap<string, ComponentSource>;

export const PAGE_COMPONENTS_FILE = "node_modules/.vuesho/page-components.d.ts";

/** The declaration of the components of the pages for `vuesho/type-check`, which a page reads from `vuesho/type-check/vue`. */
export function generatePageComponentTypes(components: ComponentMap): string {
  const lines = [
    "export {};",
    "",
    'declare module "vuesho/type-check/vue" {',
    "  interface PageComponents {",
  ];
  for (const [name, { from, export: own }] of components) {
    if (!/^[A-Z]/.test(name)) continue;
    const module = JSON.stringify(from.replace(/\.([cm]?)ts(x?)$/, ".$1js$2"));
    lines.push(`    ${name}: typeof import(${module})[${JSON.stringify(own)}];`);
  }
  lines.push("  }", "  interface Prepared {", "    pageComponents: true;", "  }", "}", "");

  return lines.join("\n");
}

export const COMPONENTS_DIR = "src/components/content";

export const generateComponentImports = (
  imports: Iterable<readonly [local: string, source: ComponentSource]>,
) =>
  Array.from(imports, ([local, { from, export: name }]) => {
    const binding = name === local ? name : `${name} as ${local}`;
    return `import { ${binding} } from ${JSON.stringify(from)};`;
  }).join("\n");
