import { globSync, statSync } from "node:fs";
import path from "node:path";
import type { MarkdownIt, StateCore, Token } from "markdown-it";
import { diagnose, type MarkdownEnv } from "./env";
import { replaceElements, readTagAttributes, createVueElement } from "./vue-elements";

type FileNode = { name: string; children?: FileNode[]; open?: boolean };

function createTreeTokens(
  state: StateCore,
  from: Token,
  roots: FileNode[],
  markdown?: string,
): Token[] {
  const createElement = (
    name: string,
    attributes: Record<string, string | null>,
    nesting: 1 | -1,
  ) => createVueElement(state, name, attributes, nesting, from);

  const tokens = [
    markdown === undefined
      ? createElement("Files", {}, 1)
      : createVueElement(state, "Files", {}, 1, from, { markdown }),
  ];

  const visit = (node: FileNode) => {
    if (!node.children) {
      tokens.push(createElement("File", { name: node.name }, 1), createElement("File", {}, -1));
      return;
    }

    tokens.push(
      createElement("Folder", { name: node.name, ...(node.open && { defaultOpen: null }) }, 1),
    );
    for (const child of node.children) visit(child);
    tokens.push(createElement("Folder", {}, -1));
  };

  for (const root of roots) visit(root);
  tokens.push(createElement("Files", {}, -1));

  return tokens;
}

function readDrawnTree(content: string): FileNode[] {
  const roots: FileNode[] = [];
  const columns: FileNode[] = [];

  for (const line of content.split(/\r?\n/)) {
    const name = line.replace(/^[\s│├└─]+/, "");
    if (!name) continue;
    const column = line.length - name.length;
    let parent: FileNode | undefined;
    for (let i = column - 1; i >= 0 && !parent; i--) parent = columns[i];

    const node: FileNode = name.endsWith("/") ? { name, children: [], open: true } : { name };
    columns[column] = node;

    if (!parent) {
      roots.push(node);
      continue;
    }

    parent.open = true;
    parent.children ??= [];
    parent.children.push(node);
  }

  return roots;
}

const AUTO_FILES = new Set(["auto-files", "AutoFiles"]);

export function files(md: MarkdownIt): void {
  md.core.ruler.after("inline", "files", (state) => {
    const tokens = replaceElements(state.tokens, AUTO_FILES, (from) => {
      const env = state.env as MarkdownEnv;
      const include: string[] = [];
      const exclude: string[] = [];
      let dir: string | undefined;
      let open = false;
      const report = (message: string): Token[] => {
        diagnose(state, from, "E-AUTO-FILES", message);
        return [];
      };

      for (const { name, value } of readTagAttributes(from) ?? []) {
        const bound = /^(?::|v-bind:)(dir|pattern)$/.exec(name)?.[1];
        if (bound) {
          return report(
            `\`${name}\` of \`<auto-files>\` is bound: write \`${bound}\` as text, since the build reads it before the page runs.`,
          );
        }

        if (name === "dir" && value !== null) {
          dir = value;
        } else if (name === "pattern" && value !== null) {
          if (value.startsWith("!")) exclude.push(value.slice(1));
          else include.push(value);
        } else if (name === "defaultOpenAll" || name === "default-open-all") {
          open = true;
        }
      }
      if (include.length === 0 && exclude.length === 0) {
        return report(
          '`<auto-files>` has no `pattern`: give it the files to list, like `pattern="**/*.ts"`.',
        );
      }

      const cwd = path.resolve(path.dirname(env.file), dir ?? "");
      if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
        return report(
          `\`dir="${dir}"\` of \`<auto-files>\` names no folder: give a folder relative to the file.`,
        );
      }

      env.dependencies.push(cwd);

      const found: string[] = [];

      for (const entry of globSync(include, { cwd, exclude, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        found.push(
          path.relative(cwd, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"),
        );
      }

      found.sort();

      const root: FileNode = { name: path.basename(cwd), children: [], open };
      const folders = new Map<string, FileNode>([[".", root]]);
      const findFolder = (folderPath: string): FileNode => {
        let folder = folders.get(folderPath);
        if (!folder) {
          folder = { name: path.posix.basename(folderPath), children: [], open };
          findFolder(path.posix.dirname(folderPath)).children!.push(folder);
          folders.set(folderPath, folder);
        }

        return folder;
      };

      for (const file of found) {
        findFolder(path.posix.dirname(file)).children!.push({ name: path.posix.basename(file) });
      }

      return createTreeTokens(state, from, [root], `\`\`\`\n${found.join("\n")}\n\`\`\``);
    });

    state.tokens = [];

    for (const token of tokens) {
      const drawn =
        token.type === "fence" && token.info.trim().split(/\s+/)[0] === "files"
          ? readDrawnTree(token.content)
          : [];

      if (drawn.length === 0) {
        state.tokens.push(token);
        continue;
      }

      const markdown = `${token.markup}${token.info}\n${token.content}${token.markup}`;
      state.tokens.push(...createTreeTokens(state, token, drawn, markdown));
    }
  });
}
