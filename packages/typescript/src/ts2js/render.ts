import type { MarkdownIt, Token } from "markdown-it";
import type * as TS from "typescript";
import { generateCodeBlockTabs, diagnose } from "vuesho/markdown";
import { loadTypeScript } from "../generator/project";
import type { Ts2jsPluginOptions } from "./plugin";

// The grammar of the attributes of a code block of Fumadocs, `parseCodeBlockAttributes()` of `fumadocs-core`.
const TRIGGER = /(?<=^|\s)ts2js(?![\w-])(?:=(?:"([^"]*)"|'([^']*)'|(\d+)))?/;

/**
 * A code block of TypeScript with `ts2js` in its meta, as the tabs `TypeScript` and `JavaScript`, the code without its
 * types in the second. The rest of the meta is the meta of both blocks, or `ts2js="…"` is the one of the JavaScript.
 */
export function ts2js(md: MarkdownIt, options: Ts2jsPluginOptions): void {
  const { disableTrigger = false, defaultValue = "ts", tabGroup } = options;
  let converter: ReturnType<typeof createConverter> | undefined;

  // The rule runs before the include, so a block of an included file is reported at its line there. Each block is a set
  // of code tabs of its own, so it never joins a neighbouring block with a `tab`.
  md.core.ruler.after("inline", "ts2js", (state) => {
    // A code block of TypeScript marked `ts2js` becomes the tabs of its code and of its JavaScript.
    state.tokens = state.tokens.flatMap((token): Token | Token[] => {
      if (token.type !== "fence") return token;

      const [, lang = "", meta = ""] = /^(\S*)\s*([\s\S]*)$/.exec(token.info.trim())!;
      if (lang !== "ts" && lang !== "tsx") return token;

      const trigger = TRIGGER.exec(meta);
      if (!trigger && !disableTrigger) return token;

      converter ??= createConverter(loadTypeScript());
      const result = converter(token.content, lang);
      if ("error" in result) {
        diagnose(
          state,
          token,
          "E-TS2JS",
          `The code block can't be converted to JavaScript, at its line ${result.line}: ${result.error}`,
        );
        return token;
      }

      // The meta of both blocks, and the meta that `ts2js="…"` gives the JavaScript.
      const shared = trigger ? meta.replace(TRIGGER, "").trim() : meta;
      const own = trigger?.[1] ?? trigger?.[2] ?? trigger?.[3];
      /** A code block with the place of the source block. */
      const createFence = (info: string, content: string) => {
        const fence = new state.Token("fence", "code", 0);
        fence.info = info.trim();
        fence.content = content;
        fence.map = token.map;
        fence.markup = token.markup;
        fence.level = token.level;
        return fence;
      };

      const tabs = [
        { value: "TypeScript", tokens: [createFence(`${lang} ${shared}`, token.content)] },
        {
          value: "JavaScript",
          tokens: [createFence(`${lang === "tsx" ? "jsx" : "js"} ${own ?? shared}`, result.code)],
        },
      ];
      if (defaultValue === "js") tabs.reverse();

      return generateCodeBlockTabs(state, token, {
        tabs,
        persist: tabGroup ? { id: tabGroup } : false,
        // The Markdown of the page keeps the code block as written.
        markdown: `${token.markup}${token.info}\n${token.content}${token.markup}`,
      });
    });
  });
}

/**
 * Converts TypeScript to JavaScript with `transpileModule()` of TypeScript, which keeps the comments and writes an enum
 * as code, then indents the result as the source is indented, with the formatting of TypeScript's language service.
 */
function createConverter(ts: typeof TS) {
  let file = "index.js";
  let text = "";
  let version = 0;
  const service = ts.createLanguageService(
    {
      getCompilationSettings: () => ({ allowJs: true, jsx: ts.JsxEmit.Preserve, noLib: true }),
      getScriptFileNames: () => [file],
      getScriptVersion: () => String(version),
      getScriptSnapshot: (name) => (name === file ? ts.ScriptSnapshot.fromString(text) : undefined),
      getCurrentDirectory: () => "/",
      getDefaultLibFileName: () => "lib.d.ts",
      fileExists: (name) => name === file,
      readFile: (name) => (name === file ? text : undefined),
    },
    ts.createDocumentRegistry(),
  );

  return (code: string, lang: "ts" | "tsx"): { code: string } | { error: string; line: number } => {
    const out = ts.transpileModule(code, {
      fileName: `index.${lang}`,
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.Preserve,
        newLine: ts.NewLineKind.LineFeed,
        // A block without an import would get `"use strict"`. TypeScript 6 deprecates this option, and keeps it.
        alwaysStrict: false,
      },
    });
    // A problem without a file is the deprecation of `alwaysStrict`, not a problem of the code.
    const problem = out.diagnostics?.find((diagnostic) => diagnostic.file);
    if (problem) {
      return {
        error: ts.flattenDiagnosticMessageText(problem.messageText, "\n"),
        line: problem.file!.getLineAndCharacterOfPosition(problem.start ?? 0).line + 1,
      };
    }

    file = lang === "tsx" ? "index.jsx" : "index.js";
    text = out.outputText;
    version++;

    // The indent step of the code: tabs, or the fewest spaces of an indented line, and 2 without one.
    let tabs = false;
    let size = Infinity;
    for (const [, space] of code.matchAll(/^([ \t]+)\S/gm)) {
      if (space!.startsWith("\t")) {
        tabs = true;
        size = 4;
        break;
      }
      size = Math.min(size, space!.length);
    }
    if (size === Infinity) size = 2;

    const edits = service.getFormattingEditsForDocument(file, {
      ...ts.getDefaultFormatCodeSettings("\n"),
      indentSize: size,
      tabSize: size,
      convertTabsToSpaces: !tabs,
      semicolons: ts.SemicolonPreference.Ignore,
    });

    // From the end, so an edit moves none of the edits before it.
    let result = text;
    for (const edit of edits.toSorted((a, b) => b.span.start - a.span.start)) {
      const { start, length } = edit.span;
      result = result.slice(0, start) + edit.newText + result.slice(start + length);
    }

    return { code: result };
  };
}
