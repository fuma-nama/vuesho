import path from "node:path";
import type { MarkdownIt, MarkdownItOptions, Token } from "markdown-it";
import {
  diagnose,
  replaceElements,
  getStructuredData,
  readTagAttributes,
  createVueElement,
  type MarkdownEnv,
} from "vuesho/markdown";
import { getFilesRead, type GeneratedDoc, type Generator } from "../generator";
import { readEntry, renderSearchRow, typeTableToMarkdown } from "./markdown";
import type { AutoTypeTablePluginOptions } from "./plugin";

const TAG_NAMES = new Set(["auto-type-table", "AutoTypeTable"]);
const BUILD_ATTRIBUTES = new Set(["path", "name", "type", "cwd"]);
// Vue reads a name like these whole after `#`, so a slot of `TypeTable` can have it. An entry or a parameter of another
// name, like one with a space, has its fields as text.
const SLOT_NAME = /^[\w$-]+(?:\.[\w$-]+)*$/;
const BOUND_ATTRIBUTE = /^(?::|v-bind:|\.)([^.[\]]+)/;

export function autoTypeTable(
  md: MarkdownIt,
  options: AutoTypeTablePluginOptions & { generator: Generator },
): void {
  const { generator, ...generateOptions } = options;
  // A description is JSDoc, where `Array<T>` is text, so it is parsed without HTML, by a markdown-it of the page's own
  // class, so its tokens are those the page's renderer reads.
  const Parser = md.constructor as new (options: MarkdownItOptions) => MarkdownIt;
  const descriptions = new Parser({ html: false, linkify: true });

  // The rule runs after the inline rules, so before the include, where `env.file` is the included file whose paths it
  // resolves.
  md.core.ruler.after("inline", "auto_type_table", (state) => {
    state.tokens = replaceElements(state.tokens, TAG_NAMES, (tag): Token[] => {
      const env = state.env as MarkdownEnv;
      const { info: name } = tag;
      const report = (code: string, message: string) => diagnose(state, tag, code, message);

      const table: { path?: string; name?: string; type?: string; cwd?: boolean } = {};
      const attributes: Record<string, string | null> = {};
      for (const { name: written, value } of readTagAttributes(tag) ?? []) {
        if (/^[\w-]+$/.test(written)) {
          if (written === "cwd") table.cwd = true;
          else if (BUILD_ATTRIBUTES.has(written)) table[written as "path"] = value ?? "";
          else attributes[written] = value;
          continue;
        }

        const arg = BOUND_ATTRIBUTE.exec(written)?.[1];
        if (arg && (BUILD_ATTRIBUTES.has(arg) || arg === "id")) {
          const reason =
            arg === "id"
              ? "the search records of the table link to it when the page compiles"
              : "the build reads it before the page runs";
          report(
            "E-AUTO-TYPE-TABLE-ATTRIBUTE",
            `\`${written}\` of \`<${name}>\` is bound: write \`${arg}\` as text, since ${reason}.`,
          );
          return [];
        }
        attributes[written] = value;
      }

      if (table.path === undefined && table.type === undefined) {
        report(
          "E-AUTO-TYPE-TABLE",
          `\`<${name}>\` has neither \`path\` nor \`type\`: give it the file or the type of its table.`,
        );
        return [];
      }

      let docs: GeneratedDoc[];
      try {
        const base = table.cwd ? process.cwd() : path.dirname(env.file);
        const file = table.path === undefined ? undefined : path.resolve(base, table.path);
        docs = generator.generateTypeTable(
          { path: file, name: table.name, type: table.type },
          generateOptions,
        );
      } catch (error) {
        report(
          "E-AUTO-TYPE-TABLE",
          `\`<${name}>\` fails: ${error instanceof Error ? error.message : String(error)}`,
        );
        return [];
      }

      env.dependencies.push(...getFilesRead(docs));
      if (docs.length === 0) {
        report(
          "E-AUTO-TYPE-TABLE",
          `\`<${name}>\` has no table: name the export of ${table.path === undefined ? "`type`" : `\`${table.path}\``} with \`name\`.`,
        );
        return [];
      }

      const tokens: Token[] = [];
      for (const doc of docs) {
        const id = attributes.id ?? `type-table-${doc.id}`;
        const createElementToken = (
          name: string,
          attrs: Record<string, string | null>,
          nesting: 1 | -1,
        ) => createVueElement(state, name, attrs, nesting, tag);
        // The DOM of `renderTypeToHast` of `fumadocs-typescript`.
        const createTypeTokens = (text: string) => {
          const code = new state.Token("code_inline", "code", 0);
          code.content = text;
          code.info = "ts";

          const inline = new state.Token("inline", "", 0);
          inline.map = tag.map;
          inline.children = [code];

          return [
            createElementToken("span", { class: "shiki" }, 1),
            inline,
            createElementToken("span", {}, -1),
          ];
        };
        const parseMarkdown = (text: string) => descriptions.parse(text, {});

        const slots: Token[] = [];
        const addSlot = (name: string, content: Token[]) =>
          slots.push(
            createElementToken("template", { [`#${name}`]: null }, 1),
            ...content,
            createElementToken("template", {}, -1),
          );

        const tableType: Record<string, Record<string, unknown>> = {};
        const entries = doc.entries.map(readEntry);
        for (const { entry, tags } of entries) {
          const node: Record<string, unknown> = {
            type: entry.simplifiedType,
            required: entry.required,
          };
          tableType[entry.name] = node;
          if (entry.typeHref) node.typeDescriptionLink = entry.typeHref;
          if (entry.deprecated) node.deprecated = true;

          const slotKey = SLOT_NAME.test(entry.name) ? entry.name : undefined;
          if (slotKey === undefined) {
            node.typeDescription = entry.type;
            node.default = tags.default;
            node.description = entry.description || undefined;
            node.returns = tags.returns;
          } else {
            addSlot(`${slotKey}.type`, createTypeTokens(entry.simplifiedType));
            addSlot(`${slotKey}.typeDescription`, createTypeTokens(entry.type));
            if (tags.default) addSlot(`${slotKey}.default`, createTypeTokens(tags.default));
            if (entry.description) {
              addSlot(`${slotKey}.description`, parseMarkdown(entry.description));
            }
            if (tags.returns) addSlot(`${slotKey}.returns`, parseMarkdown(tags.returns));
          }
          if (!tags.params) continue;

          const parameters: { name: string; description: string }[] = [];
          for (const param of tags.params) {
            if (slotKey !== undefined && param.description && SLOT_NAME.test(param.name)) {
              addSlot(`${slotKey}.parameters.${param.name}`, parseMarkdown(param.description));
              parameters.push({ name: param.name, description: "" });
            } else {
              parameters.push({ name: param.name, description: param.description });
            }
          }
          node.parameters = parameters;
        }

        // The JSON is an expression in an attribute, where `&` would start a character reference.
        const value = JSON.stringify(tableType).replace(/&/g, "\\u0026");
        const open = createVueElement(
          state,
          "TypeTable",
          { id, ...attributes, ":type": value },
          1,
          tag,
          {
            markdown: typeTableToMarkdown(
              doc,
              { heading: table.path !== undefined || table.name !== undefined },
              entries,
            ),
          },
        );
        const records = getStructuredData(open);
        for (const read of entries) {
          records.push({
            heading: `${id}-${read.entry.name}`,
            content: renderSearchRow(read),
            table: id,
          });
        }

        tokens.push(open, ...slots, createElementToken("TypeTable", {}, -1));
      }

      return tokens;
    });
  });
}
