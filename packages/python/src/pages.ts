import path from "node:path";
import { md } from "vuesho/client";
import { escapeAttribute, escapeDocstring } from "./escape";

// The JSON that `fumapy-generate` writes for a package, as `fumadocs-python` reads it.

export interface PyModule {
  name: string;
  /** The dotted path, like `httpx._client`. */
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
  attributes: PyAttribute[];
  functions: Record<string, PyFunction>;
}

export interface PyFunction {
  name: string;
  /** The parameters and the return type, like `(url, *, params=None) -> Response`. */
  signature: string;
  description: string | null;
  docstring: DocstringSection[] | null;
  parameters: PyParameter[];
  returns: { annotation: string | null; description: string | null };
  source: string;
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

/**
 * A section of a docstring that griffe parsed. The pages show the kinds `text` (a string), `admonition` (with a
 * `title`, and `annotation` and `description` in its value) and `examples` (a list of pairs of a kind and a text).
 */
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
  /** The file of the page, like `httpx/-_client/Client.md`. */
  path: string;
  title: string;
  kind: PythonPageKind;
  /** Writes the Markdown of the page, without its frontmatter, once the page compiles. */
  markdown: () => string;
}

/** A page whose Markdown is written once the page compiles, from the path of its file, which its links start from. */
interface PendingPage {
  path: string;
  title: string;
  kind: PythonPageKind;
  write: (from: string) => string[];
}

/**
 * A page per module and class, as `build.ts` of `fumadocs-python` builds them: a class comes before its module, and a
 * module with classes or modules is the index of its folder. The Markdown writes the components of `ui/components` as
 * HTML. Collections leave out the files and folders whose name starts with `_`, like `_client` of a private module, so
 * such a name is written `-_client`, which no name of Python can be.
 */
export function buildPages(root: PyModule, groupBy: PythonGroupBy = "module"): PythonPage[] {
  const pending: PendingPage[] = [];

  /** The file of a module or a class, by its dotted path, without the extension. */
  function getFilePath(dottedPath: string): string {
    let own = dottedPath;
    if (groupBy === "none")
      own = dottedPath === root.path ? "" : dottedPath.slice(root.path.length + 1);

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
        if (cls.attributes.length > 0) out.push("## Attributes", renderAttributes(cls.attributes));

        // The constructor leads, in place of a section of the parameters of the class.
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
    // Only a module with pages of its own needs a folder.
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

/**
 * An element of HTML alone on its line, which starts a block of HTML until a blank line, so its content is Markdown. It
 * has an end tag even without content, since HTML closes no element of a component by `/>`. An array is written as
 * JSON, which the body of a page reads, as the renderer of `fumadocs-python` evaluates an array of strings.
 */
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

/** Cards of pages, whose links the render of a page resolves from the file of the page. */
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

/** A function: its description, its source, its parameters and what it returns. */
function renderFunction(func: PyFunction): string {
  const children = describe(func.description, func.docstring);
  if (func.source.length > 0) {
    children.push(renderElement("PySourceCode", {}, [md.fence(func.source, "python").trim()]));
  }
  if (func.parameters.length > 0) {
    children.push(renderElement("div", {}, func.parameters.map(renderParameter)));
  }
  children.push(
    renderElement(
      "PyFunctionReturn",
      { type: func.returns.annotation },
      func.returns.description ? [escapeDocstring(func.returns.description)] : [],
    ),
  );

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

/** The description of a module, a class or a function, then the sections of its docstring. */
function describe(description: string | null, sections: DocstringSection[] | null): string[] {
  const out = renderDocstringSections(sections);
  if (description) out.unshift(escapeDocstring(description));

  return out;
}

/** The sections of a docstring that the pages show: its text, its admonitions and its examples. */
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
    }
  }

  return out;
}
