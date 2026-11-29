import { parseCodeBlockAttributes } from "fumadocs-core/mdx-plugins/codeblock-utils";
import type { MarkdownIt, StateCore, Token } from "markdown-it";
import convert from "npm-to-yarn";
import { parseInfo } from "./code";
import { inheritSource, type PageEnv } from "./env";
import { readTag } from "./vue-elements";
import {
  createElementNode,
  flattenTree,
  groupLists,
  groupTree,
  isBranch,
  buildTree,
  type Node,
} from "./token-tree";

/** The elements of tabs, as `groupCodeTabs()` of Fumadocs names them. */
const TABS = {
  CodeBlockTabs: {
    list: "CodeBlockTabsList",
    trigger: "CodeBlockTabsTrigger",
    tab: "CodeBlockTab",
  },
  Tabs: { list: "TabsList", trigger: "TabsTrigger", tab: "TabsContent" },
};

type TabsType = keyof typeof TABS;

/** Shares the tab a reader picks with every set of tabs of the group `id`, on this page and the next ones. */
interface TabsPersist {
  id: string;
}

interface Trigger {
  value: string;
  label: string;
  when: readonly string[];
}

function buildTabsContent(
  state: StateCore,
  from: Token,
  type: TabsType,
  triggers: readonly Trigger[],
  tabs: Node[],
): Node[] {
  const names = TABS[type];
  const buttons = triggers.map(({ value, label, when }) => {
    // The label takes the source of its trigger, the token before it, which `createVueElement()` gives the one of `from`.
    const text = Object.assign(new state.Token("inline", "", 0), { content: label, map: from.map });
    text.children = [Object.assign(new state.Token("text", "", 0), { content: label })];

    const attributes: Record<string, string | null> = { value };

    if (when.length > 0) attributes["v-if"] = when.join(" && ");
    return createElementNode(state, from, names.trigger, attributes, [
      { token: text, children: [] },
    ]);
  });

  // The Markdown of a page has the code blocks of the tabs, without the list of their triggers.
  return [createElementNode(state, from, names.list, {}, buttons, { markdown: "" }), ...tabs];
}

/** A tab of code blocks: its value, its label, and the tokens of its content. */
interface CodeBlockTab {
  value: string;
  /** @defaultValue `value` */
  label?: string;
  tokens: Token[];
}

export interface CodeBlockTabsOptions {
  /** The tabs to render, each with its value, an optional label, and markdown-it tokens. */
  tabs: CodeBlockTab[];
  /** The tab open first. @defaultValue the first tab */
  defaultValue?: string;
  /** Keeps the selected tab in sync across blocks with the same group ID, or `false` to turn it off. */
  persist?: TabsPersist | false;
  /**
   * The tabs in the Markdown of the page, like the code block they are made from.
   * @defaultValue the code blocks of the tabs
   */
  markdown?: string;
}

/**
 * The tokens of a set of code tabs, which a core rule writes in place of `from`, like `generateCodeBlockTabs()` of
 * Fumadocs: `CodeBlockTabs` with a trigger and a tab for each item. A token of a tab without a source of its own takes
 * the one of `from`, so a problem in it is at the lines of the file `from` comes from.
 */
export function generateCodeBlockTabs(
  state: StateCore,
  from: Token,
  { tabs, defaultValue = tabs[0]?.value, persist, markdown }: CodeBlockTabsOptions,
): Token[] {
  const { sources } = state.env as PageEnv;
  const nodes: Node[] = [];
  const triggers: Trigger[] = [];

  for (const { value, label = value, tokens } of tabs) {
    for (const token of tokens) if (!sources.has(token)) inheritSource(state.env, token, from);
    nodes.push(
      createElementNode(state, from, TABS.CodeBlockTabs.tab, { value }, buildTree(tokens)),
    );
    triggers.push({ value, label, when: [] });
  }

  const attributes: Record<string, string | null> = {
    ...(defaultValue !== undefined && { defaultValue }),
    ...(persist && { groupId: persist.id, persist: null }),
  };

  return flattenTree([
    createElementNode(
      state,
      from,
      "CodeBlockTabs",
      attributes,
      buildTabsContent(state, from, "CodeBlockTabs", triggers, nodes),
      markdown === undefined ? undefined : { markdown },
    ),
  ]);
}

interface CodeTab {
  name: string;
  group?: string;
  info: string;
}

export function codeTabs(md: MarkdownIt): void {
  // Right after `vue_headings`, so it runs after the include, and the code blocks of included files are tabs too, and
  // before the rules that plugins push, like Mermaid's, which replace code blocks, whatever the order of the plugins.
  md.core.ruler.after("vue_headings", "vue_code_tabs", (state) => {
    const grouped = groupTree(buildTree(state.tokens), (children, parent) =>
      groupLists(
        children,
        (node): CodeTab | false => {
          const fence = node.token;
          if (fence.type !== "fence") return false;
          const { lang, meta } = parseInfo(fence.info);
          const { attributes, rest } = parseCodeBlockAttributes(meta, ["tab", "tab-group"]);
          if (typeof attributes.tab !== "string") return false;
          const group = attributes["tab-group"];

          return {
            name: attributes.tab,
            group: typeof group === "string" ? group : undefined,
            info: `${lang} ${rest}`.trim(),
          };
        },
        // A list of code blocks with tabs is written as `groupCodeTabs()` of Fumadocs does
        // (`packages/shared/code-tab.ts`). A tab is where its code blocks are, so the tab of a code block in a branch of
        // `v-if` renders with its branch, and its trigger has the conditions of the branch. The tabs render again when
        // the set of tabs that render changes.
        (nodes, items) => {
          const from = items[0]!.node.token;

          // Inside an element of tabs, the code blocks are its tabs, and `Tabs` with `items` renders its triggers.
          const own = parent?.token.type === "vue_open" && parent.token.info in TABS;
          const type: TabsType = own ? (parent.token.info as TabsType) : "CodeBlockTabs";
          const listed =
            own &&
            type === "Tabs" &&
            !!readTag(parent.token)?.attributes.some(({ name }) =>
              /^(?::|v-bind:)?items$/.test(name),
            );

          const itemsByNode = new Map(items.map((item) => [item.node, item]));
          const triggers: Trigger[] = [];
          const collectTabs = (siblings: Node[]): Node[] => {
            const out: Node[] = [];
            const tabs = new Map<string, Node>();

            for (const node of siblings) {
              const item = itemsByNode.get(node);
              if (!item) {
                if (isBranch(node)) node.children = collectTabs(node.children);
                out.push(node);
                continue;
              }

              const { name, info } = item.data;
              // The Markdown of the page keeps the info as written, with the tab.
              node.token.meta = { ...node.token.meta, info: node.token.info };
              node.token.info = info;

              let tab = tabs.get(name);
              if (!tab) {
                tab = createElementNode(
                  state,
                  from,
                  listed ? "Tab" : TABS[type].tab,
                  { value: name },
                  [],
                );
                tabs.set(name, tab);
                triggers.push({ value: name, label: name, when: item.when });
                out.push(tab);
              }

              tab.children.push(node);
            }

            return out;
          };

          const tabs = collectTabs(nodes);
          const inner = listed ? tabs : buildTabsContent(state, from, type, triggers, tabs);
          if (own) return inner;
          const attributes: Record<string, string | null> = {};

          if (triggers[0]!.when.length > 0) {
            const values = triggers.map(({ value, when }) => {
              if (when.length === 0) return JSON.stringify(value);
              return `...((${when.join(" && ")}) ? [${JSON.stringify(value)}] : [])`;
            });

            const shown = `[${values.join(", ")}]`;
            attributes[":defaultValue"] = `${shown}[0]`;
            attributes[":key"] = `${shown}.join()`;
          } else attributes.defaultValue = triggers[0]!.value;

          const group = items[0]!.data.group;
          if (group !== undefined) Object.assign(attributes, { groupId: group, persist: null });

          return [createElementNode(state, from, type, attributes, inner)];
        },
      ),
    );
    state.tokens = flattenTree(grouped);
  });
}

/** A package manager of `npmPlugin()`. */
interface PackageManager {
  /** The label of its tab. */
  name: string;
  /** The value of its tab. @defaultValue `name` */
  value?: string;
  /** Its command for a command of npm. A manager without one has no tab. */
  command: (command: string) => string | undefined;
}

export interface NpmOptions {
  /** @defaultValue npm, pnpm, Yarn and Bun */
  packageManagers?: PackageManager[];
  /** Shares the package manager a reader picks across blocks, unless a block has its own `tab-group`. */
  persist?: TabsPersist | false;
}

const convertLines = (command: string, to: "pnpm" | "yarn" | "bun") =>
  command
    .split("\n")
    .map((line) => convert(line, to))
    .join("\n");

// `remarkNpm` of Fumadocs, which its MDX preset gives every page (`packages/core/src/mdx-plugins/remark-npm.ts`).
const MANAGERS: PackageManager[] = [
  { name: "npm", command: (command) => command },
  { name: "pnpm", command: (command) => convertLines(command, "pnpm") },
  { name: "yarn", command: (command) => convertLines(command, "yarn") },
  { name: "bun", command: (command) => convertLines(command, "bun") },
];

export function npm(
  md: MarkdownIt,
  { packageManagers = MANAGERS, persist }: NpmOptions = {},
): void {
  // After the include, so the blocks of included files have tabs too, and before the tabs of code blocks are grouped.
  md.core.ruler.after("vue_include", "vue_npm", (state) => {
    state.tokens = state.tokens.flatMap((token) => {
      if (token.type !== "fence") return token;
      const { lang, meta } = parseInfo(token.info);
      if (lang !== "npm" && lang !== "package-install") return token;
      let code = token.content.replace(/\n$/, "");
      if (lang === "package-install" && !/^np[mx]/.test(code)) code = `npm install ${code}`;

      const { attributes, rest } = parseCodeBlockAttributes(meta, ["tab-group"]);
      const group = attributes["tab-group"];
      const tabs: CodeBlockTab[] = [];

      for (const { name, value = name, command } of packageManagers) {
        const content = command(code);
        if (!content) continue;
        const block = Object.assign(new state.Token("fence", "code", 0), {
          info: `bash ${rest}`.trim(),
          content: `${content}\n`,
          map: token.map,
          markup: token.markup,
        });

        tabs.push({ value, label: name, tokens: [block] });
      }

      return generateCodeBlockTabs(state, token, {
        tabs,
        persist: typeof group === "string" ? { id: group } : persist,
        // The Markdown of the page keeps the code block as written.
        markdown: `${token.markup}${token.info}\n${token.content}${token.markup}`,
      });
    });
  });
}
