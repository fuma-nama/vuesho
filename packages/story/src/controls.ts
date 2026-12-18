import path from "node:path";
import { stringify } from "@ungap/structured-clone/json";
import { createProject, loadTypeScript, readComponent, type Project } from "@vuesho/typescript";
import type { NodeHandle } from "typescript/sync";
import { createTypeTreeBuilder } from "./type-tree/builder";
import { getPropertyValue } from "./type-tree/collapse";
import type { ObjectNode } from "./type-tree/types";

interface ComponentControls {
  controls: ObjectNode;
  keys: string[];
  attributes: string[];
  files: string[];
}

const toPlace = (handle: NodeHandle) => `${handle.sourceFileId}:${handle.index}`;

export function createControlsReader(tsconfigPath: string | undefined, owner: string) {
  let project: Project | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;

  return function readControls(specifier: string, name: string, from: string): ComponentControls {
    clearTimeout(idle);
    try {
      project ??= createProject(tsconfigPath, owner);
      const { siteFiles } = project;

      const moduleFile = path.join(path.dirname(from), "__vuesho_story__.ts");
      const imported = name === "default" ? "Component" : `{ ${name} as Component }`;
      // `Attributes` are those of every element.
      const moduleLines = [
        `import ${imported} from ${JSON.stringify(specifier)};`,
        'import type { IntrinsicElementAttributes } from "vue";',
        "export const component = Component;",
        "export type Attributes = IntrinsicElementAttributes[keyof IntrinsicElementAttributes];",
        "",
      ];

      return project.read(moduleFile, moduleLines.join("\n"), (tsProject, source) => {
        const { flattenDiagnosticMessage, isTypeAliasDeclaration } = loadTypeScript();
        const { program, checker } = tsProject;
        const problem =
          program.getSyntacticDiagnostics(moduleFile)[0] ??
          program.getSemanticDiagnostics(moduleFile)[0];
        if (problem) throw new Error(flattenDiagnosticMessage(problem, "\n"));

        const module = checker.getSymbolAtLocation(source)!;
        const component = readComponent(
          tsProject,
          checker.getMemberInModuleExports(module, "component")!,
        );
        if (!component) throw new Error(`\`${name}\` of \`${specifier}\` is not a component.`);

        const files = siteFiles(tsProject);
        const builder = createTypeTreeBuilder(tsProject);

        const places = new Set<string>();
        const elements = checker.getTypeAtLocation(source.statements.find(isTypeAliasDeclaration)!);
        for (const element of elements.isUnionType() ? elements.getTypes() : [elements]) {
          for (const attribute of checker.getPropertiesOfType(element)) {
            for (const handle of attribute.declarations) places.add(toPlace(handle));
          }
        }

        const properties: ObjectNode["properties"] = [];
        const keys: string[] = [];
        const attributes: string[] = [];
        for (const { symbol, type, required } of component.props) {
          const { declarations } = symbol;
          const isAttribute =
            declarations.length > 0 && declarations.every((handle) => places.has(toPlace(handle)));
          if (isAttribute) {
            attributes.push(symbol.name);
            continue;
          }

          keys.push(symbol.name);
          const value = getPropertyValue(builder.typeToNode(type, source));
          if (value) properties.push({ name: symbol.name, type: value, required });
        }

        for (const event of component.events) {
          const camel = event.replace(/-(\w)/g, (_, char: string) => char.toUpperCase());
          keys.push(`on${camel.charAt(0).toUpperCase()}${camel.slice(1)}`);
        }

        // Fumadocs edits a prop of React nodes as text, and a slot holds what a React node holds in Vue.
        for (const slot of component.slots) {
          keys.push(`#${slot}`);
          properties.push({ name: `#${slot}`, type: { type: "string" }, required: false });
        }

        return { controls: { type: "object", properties }, keys, attributes, files };
      });
    } finally {
      // Bundlers keep their workers for the whole build, so TypeScript is stopped once stories stop coming.
      idle = setTimeout(() => {
        project?.close();
        project = undefined;
      }, 1000).unref();
    }
  };
}

/**
 * The controls of a component as `generated` of `Story`, which reads them as `GeneratedControls` of
 * `src/client/types.ts`. A tree of a recursive type has cycles, which JSON can't write.
 */
export function serializeControls({ controls, keys, attributes }: ComponentControls): string {
  return stringify({ controls, keys, attributes });
}
