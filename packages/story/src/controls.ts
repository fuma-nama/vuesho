import { statSync } from "node:fs";
import path from "node:path";
import { stringify } from "@ungap/structured-clone/json";
import { createVueProject, type VueProject } from "@vuesho/typescript/vue";
import { createTypeTreeBuilder } from "./type-tree/builder";
import { getPropertyValue } from "./type-tree/collapse";
import type { ObjectNode } from "./type-tree/types";

interface ComponentControls {
  controls: ObjectNode;
  keys: string[];
  attributes: string[];
  files: string[];
}

const getFileVersion = (file: string) => {
  const stat = statSync(file, { throwIfNoEntry: false });
  return stat ? `${stat.mtimeMs}:${stat.size}` : "";
};

export function createControlsReader(tsconfigPath: string | undefined, owner: string) {
  let project: VueProject | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const readFiles = new Map<string, string>();

  return function readControls(specifier: string, name: string, from: string): ComponentControls {
    clearTimeout(idle);
    try {
      for (const [file, version] of readFiles) {
        if (getFileVersion(file) === version) continue;

        project = undefined;
        readFiles.clear();
        break;
      }

      project ??= createVueProject(tsconfigPath, owner);
      const { ts, meta, checker, siteFiles } = project;

      const moduleFile = path.join(path.dirname(from), "__vuesho_story__.ts");
      const imported = name === "default" ? "Component" : `{ ${name} as Component }`;
      // `vue-component-meta` reads the component of an export that a declaration of a variable gives. `Attributes` are those
      // of every element.
      const moduleLines = [
        `import ${imported} from ${JSON.stringify(specifier)};`,
        'import type { IntrinsicElementAttributes } from "vue";',
        "export const component = Component;",
        "export type Attributes = IntrinsicElementAttributes[keyof IntrinsicElementAttributes];",
        "",
      ];
      checker.updateFile(moduleFile, moduleLines.join("\n"));

      let controls: ComponentControls;

      try {
        const program = checker.getProgram()!;
        const source = program.getSourceFile(moduleFile)!;
        const problem =
          program.getSyntacticDiagnostics(source)[0] ?? program.getSemanticDiagnostics(source)[0];
        if (problem) throw new Error(ts.flattenDiagnosticMessageText(problem.messageText, "\n"));

        const component = checker.getComponentMeta(moduleFile, "component");
        if (component.type === meta.TypeMeta.Unknown) {
          throw new Error(`\`${name}\` of \`${specifier}\` is not a component.`);
        }

        const siteSourceFiles = siteFiles(program);
        const typeChecker = program.getTypeChecker();
        const builder = createTypeTreeBuilder({ ts, checker: typeChecker });

        const places = new Set<string>();
        const elements = typeChecker.getTypeAtLocation(
          source.statements.find(ts.isTypeAliasDeclaration)!,
        );
        for (const element of elements.isUnion() ? elements.types : [elements]) {
          for (const attribute of typeChecker.getPropertiesOfType(element)) {
            for (const node of attribute.declarations ?? []) {
              places.add(`${node.getSourceFile().fileName}:${node.getStart()}:${node.getEnd()}`);
            }
          }
        }

        const properties: ObjectNode["properties"] = [];
        const keys: string[] = [];
        const attributes: string[] = [];
        for (const prop of component.props) {
          if (prop.global) continue;

          const declarations = prop.getDeclarations();
          const isAttribute =
            declarations.length > 0 &&
            declarations.every(({ file, range }) => places.has(`${file}:${range[0]}:${range[1]}`));
          if (isAttribute) {
            attributes.push(prop.name);
            continue;
          }

          keys.push(prop.name);
          const value = getPropertyValue(builder.typeToNode(prop.getTypeObject(), source));
          if (value) properties.push({ name: prop.name, type: value, required: prop.required });
        }

        for (const event of component.events) {
          const name = event.name.replace(/-(\w)/g, (_, char: string) => char.toUpperCase());
          keys.push(`on${name.charAt(0).toUpperCase()}${name.slice(1)}`);
        }

        // Fumadocs edits a prop of React nodes as text, and a slot holds what a React node holds in Vue.
        for (const slot of component.slots) {
          keys.push(`#${slot.name}`);
          properties.push({ name: `#${slot.name}`, type: { type: "string" }, required: false });
        }

        const files = siteSourceFiles.map((sourceFile) => path.resolve(sourceFile.fileName));
        controls = { controls: { type: "object", properties }, keys, attributes, files };
      } finally {
        checker.deleteFile(moduleFile);
      }

      for (const file of controls.files) readFiles.set(file, getFileVersion(file));

      return controls;
    } finally {
      // Bundlers keep their workers for the whole build, so the checker is freed once stories stop coming.
      idle = setTimeout(() => {
        project = undefined;
        readFiles.clear();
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
