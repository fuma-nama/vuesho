import type { MarkdownIt, Token } from "markdown-it";
import { ParseError, stripTypes } from "@fumari/oxc-wasm";
import { generateCodeBlockTabs } from "../code-tabs";
import { diagnose } from "../env";
import type { Ts2jsPluginOptions } from "./index";

// The grammar of the attributes of a code block of Fumadocs, `parseCodeBlockAttributes()` of `fumadocs-core`.
const TRIGGER = /(?<=^|\s)ts2js(?![\w-])(?:=(?:"([^"]*)"|'([^']*)'|(\d+)))?/;

export function ts2js(md: MarkdownIt, options: Ts2jsPluginOptions): void {
  const { disableTrigger = false, defaultValue = "ts", tabGroup } = options;

  // The rule runs before the include, so a block of an included file is reported at its line there.
  md.core.ruler.after("inline", "ts2js", (state) => {
    state.tokens = state.tokens.flatMap((token): Token | Token[] => {
      if (token.type !== "fence") return token;

      const [, lang = "", meta = ""] = /^(\S*)\s*([\s\S]*)$/.exec(token.info.trim())!;
      if (lang !== "ts" && lang !== "tsx") return token;

      const trigger = TRIGGER.exec(meta);
      if (!trigger && !disableTrigger) return token;

      let js: string;
      try {
        js = stripTypes(token.content, lang);
      } catch (error) {
        if (!(error instanceof ParseError)) throw error;
        if (!trigger) return token;

        const line = token.content.slice(0, error.pos).split("\n").length;
        diagnose(
          state,
          token,
          "E-TS2JS",
          `The code block can't be converted to JavaScript, at its line ${line}: ${error.message}`,
        );
        return token;
      }

      const shared = trigger ? meta.replace(TRIGGER, "").trim() : meta;
      const own = trigger?.[1] ?? trigger?.[2] ?? trigger?.[3];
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
          tokens: [createFence(`${lang === "tsx" ? "jsx" : "js"} ${own ?? shared}`, `${js}\n`)],
        },
      ];
      if (defaultValue === "js") tabs.reverse();

      return generateCodeBlockTabs(state, token, {
        tabs,
        persist: tabGroup ? { id: tabGroup } : false,
        markdown: `${token.markup}${token.info}\n${token.content}${token.markup}`,
      });
    });
  });
}
