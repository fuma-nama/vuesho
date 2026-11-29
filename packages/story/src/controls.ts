import { statSync } from "node:fs";
import path from "node:path";
import { stringify } from "@ungap/structured-clone/json";
import { createVueProject, type VueProject } from "@vuesho/typescript/vue";
import { createTypeTreeBuilder } from "./type-tree/builder";
import { getPropertyValue } from "./type-tree/collapse";
import type { ObjectNode } from "./type-tree/types";

/** The controls of a component, the keys its story's arguments can set, and the files outside `node_modules` its types read. */
interface ComponentControls {
  controls: ObjectNode;
  /** Its props, the listeners of its events, and its slots as `#name`. */
  keys: string[];
  /** The attributes of its element that its type takes, which have no control. */
  attributes: string[];
  files: string[];
}

/** The version of a file the controls read, by the time it was last modified and its size. */
const getFileVersion = (file: string) => {
  const stat = statSync(file, { throwIfNoEntry: false });
  return stat ? `${stat.mtimeMs}:${stat.size}` : "";
};

/**
 * Reads the props and slots of components as `vue-tsc` reads them, with the checker of `@vuesho/typescript`, which it
 * frees once no story comes for a second, as the generator of `@vuesho/typescript` frees its own. The checker keeps the
 * files it read, so it is made again once one of those changed, like the component in the dev server. `owner` is the
 * call whose option `tsconfigPath` is, which an error names.
 */
export function createControlsReader(tsconfigPath: string | undefined, owner: string) {
  let project: VueProject | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  /** The files the checker read for the controls, by their versions then. */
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

      // The controls of the export `name` of the module `specifier`, which the page or the story at `from` imports.
      // A module next to the page imports the component as the page names it, so any export is read: the default export of
      // a `.vue` file, a component of a TypeScript file, or a component of a package.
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
        // A syntax error comes first, and the semantic check, which costs more, runs only without one.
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

        // The places of the attributes of the elements, as `vue-component-meta` gives the declarations of a prop.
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
          // The props every component has, like `class`, are left out.
          if (prop.global) continue;

          // A prop declared only by the attributes of the elements is an attribute, which has no control.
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

        // The listener of an event is a prop too, named as Vue names it, like `onItemClick` of `item-click`.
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
