import path from "node:path";
import { md } from "vuesho/client";
import { escapeAttribute, escapeDocstring } from "./escape";

export interface PyModule {
  name: string;
  path: string;
  description: string | null;
  docstring: DocstringSection[] | null;
  modules: Record<string, PyModule>;
  attributes: PyAttribute[];
  classes: Record<string, PyClass>;
  functions: Record<string, PyFunction>;
}

export interface PyClass {
  name: string;
  path: string;
  description: string | null;
  docstring: DocstringSection[] | null;
  /** The parameters of its constructor, also of one it inherits. */
  parameters: PyParameter[];
  attributes: PyAttribute[];
  functions: Record<string, PyFunction>;
}

export interface PyFunction {
  name: string;
  signature: string;
  description: string | null;
  docstring: DocstringSection[] | null;
  parameters: PyParameter[];
  returns: PyReturn & {
    /** Each value that the docstring documents, when it documents several. */
    items?: PyReturn[];
  };
  source: string;
}

export interface PyReturn {
  annotation: string | null;
  description: string | null;
}

export interface PyAttribute {
  name: string;
  annotation: string | null;
  description: DocstringSection[] | null;
  value: string | null;
}

export interface PyParameter {
  name: string;
  annotation: string | null;
  description: string | DocstringSection[] | null;
  value?: string | null;
}

export interface DocstringSection {
  kind: string;
  value: unknown;
  title?: string;
}

export type PythonPageKind = "module" | "class";

/**
 * Where the pages go: `module` puts them in a folder named after the package, like `httpx/_client/Client.md`, and `none`
 * at the root, like `_client/Client.md`.
 */
export type PythonGroupBy = "module" | "none";

export interface PythonPage {
  path: string;
  title: string;
  kind: PythonPageKind;
  markdown: () => string;
}

interface PendingPage {
  path: string;
  title: string;
  kind: PythonPageKind;
  write: (from: string) => string[];
}

export function buildPages(root: PyModule, groupBy: PythonGroupBy = "module"): PythonPage[] {
  const pending: PendingPage[] = [];

  function getFilePath(dottedPath: string): string {
    let own = dottedPath;
    if (groupBy === "none") {
      own = dottedPath === root.path ? "" : dottedPath.slice(root.path.length + 1);
    }

    // A collection leaves out a file whose name starts with `_`, and no name of Python starts with `-`.
    const names = own.split(".").filter(Boolean);
    return names.map((name) => (name.startsWith("_") ? `-${name}` : name)).join("/");
  }

  function createClassPage(cls: PyClass): PendingPage {
    return {
      path: `${getFilePath(cls.path)}.md`,
      title: cls.name,
      kind: "class",
      write() {
        const out = describe(cls.description, cls.docstring);
        if (!cls.functions.__init__ && cls.parameters.length > 0) {
          out.push("## Parameters", renderElement("div", {}, cls.parameters.map(renderParameter)));
        }
        if (cls.attributes.length > 0) out.push("## Attributes", renderAttributes(cls.attributes));

        const functions = Object.values(cls.functions);
        functions.sort((a, b) => Number(isConstructor(b)) - Number(isConstructor(a)));
        if (functions.length > 0) out.push("## Functions", ...functions.map(renderFunction));

        return out;
      },
    };
  }

  function createModulePage(mod: PyModule): PendingPage {
    const classes = Object.values(mod.classes).map(createClassPage);
    pending.push(...classes);
    const modules = Object.values(mod.modules).map(createModulePage);

    const dir = getFilePath(mod.path);
    const hasFolder = classes.length > 0 || modules.length > 0;
    let file = `${dir}.md`;
    if (!dir) file = "index.md";
    else if (hasFolder) file = `${dir}/index.md`;

    const page: PendingPage = {
      path: file,
      title: mod.name,
      kind: "module",
      write(from) {
        const out = describe(mod.description, mod.docstring);
        if (mod.attributes.length > 0) out.push(renderAttributes(mod.attributes));

        const tabs: string[] = [];
        const panels: string[] = [];
        const addTab = (name: string, children: string[]) => {
          tabs.push(name);
          panels.push(renderElement("Tab", { value: name }, children));
        };

        if (classes.length > 0) addTab("Class", [renderCards(from, classes)]);
        const functions = Object.values(mod.functions);
        if (functions.length > 0) addTab("Functions", functions.map(renderFunction));
        if (modules.length > 0) addTab("Modules", [renderCards(from, modules)]);

        if (tabs.length > 0) out.push(renderElement("Tabs", { items: tabs }, panels));

        return out;
      },
    };

    pending.push(page);
    return page;
  }

  createModulePage(root);

  return pending.map(({ path, title, kind, write }) => ({
    path,
    title,
    kind,
    markdown: () => write(path).join("\n\n"),
  }));
}

// A tag alone on its line starts an HTML block, which a blank line ends, so the children between blank lines are
// Markdown (https://spec.commonmark.org/0.31.2/#html-blocks). HTML closes no custom element by `/>`.
function renderElement(
  name: string,
  attributes: Record<string, string | string[] | null | undefined>,
  children: string[] = [],
): string {
  let tag = name;
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined) continue;
    tag += ` ${key}="${escapeAttribute(typeof value === "string" ? value : JSON.stringify(value))}"`;
  }

  if (children.length === 0) return `<${tag}>\n</${name}>`;
  return `<${tag}>\n\n${children.join("\n\n")}\n\n</${name}>`;
}

function renderCards(from: string, targets: PendingPage[]): string {
  const cards = targets.map((target) => {
    const href = path.posix.relative(path.posix.dirname(from), target.path);
    return renderElement("Card", {
      title: target.title,
      href: href.startsWith(".") ? href : `./${href}`,
    });
  });

  return renderElement("Cards", {}, cards);
}

const isConstructor = (func: PyFunction) => func.name === "__init__";

function renderFunction(func: PyFunction): string {
  const children = describe(func.description, func.docstring);
  if (func.source.length > 0) {
    children.push(renderElement("PySourceCode", {}, [md.fence(func.source, "python").trim()]));
  }
  if (func.parameters.length > 0) {
    children.push(renderElement("div", {}, func.parameters.map(renderParameter)));
  }
  for (const { annotation, description } of func.returns.items ?? [func.returns]) {
    children.push(
      renderElement(
        "PyFunctionReturn",
        { type: annotation },
        description ? [escapeDocstring(description)] : [],
      ),
    );
  }

  return renderElement(
    "PyFunction",
    { name: func.name, type: func.signature, kind: isConstructor(func) ? "constructor" : null },
    children,
  );
}

function renderParameter(param: PyParameter): string {
  const description =
    typeof param.description === "string"
      ? [escapeDocstring(param.description)]
      : renderDocstringSections(param.description);
  return renderElement(
    "PyParameter",
    { name: param.name, type: param.annotation, value: param.value },
    description,
  );
}

function renderAttributes(attributes: PyAttribute[]): string {
  const items = attributes.map((attr) =>
    renderElement(
      "PyAttribute",
      { name: attr.name, type: attr.annotation, value: attr.value },
      renderDocstringSections(attr.description),
    ),
  );
  return renderElement("PyAttributes", {}, items);
}

function describe(description: string | null, sections: DocstringSection[] | null): string[] {
  const out = renderDocstringSections(sections);
  if (description) out.unshift(escapeDocstring(description));

  return out;
}

const LISTED_SECTIONS = new Set(["raises", "warns", "yields", "receives"]);

function renderDocstringSections(sections: DocstringSection[] | null): string[] {
  const out: string[] = [];
  for (const section of sections ?? []) {
    if (section.kind === "text") {
      out.push(escapeDocstring(section.value as string));
    } else if (section.kind === "admonition") {
      const { annotation, description } = section.value as {
        annotation: string;
        description: string;
      };
      out.push(
        renderElement("Callout", { title: section.title, type: annotation }, [
          escapeDocstring(description),
        ]),
      );
    } else if (section.kind === "examples") {
      for (const [kind, value] of section.value as [string, string][]) {
        out.push(kind === "text" ? escapeDocstring(value) : md.fence(value, "python").trim());
      }
    } else if (LISTED_SECTIONS.has(section.kind)) {
      let list = `**${section.kind[0]!.toUpperCase()}${section.kind.slice(1)}**\n`;
      for (const item of section.value as { annotation: string; description: string }[]) {
        list += `\n- \`${item.annotation}\`: ${escapeDocstring(item.description)}`;
      }
      out.push(list);
    }
  }

  return out;
}
