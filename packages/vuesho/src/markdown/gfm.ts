import type { MarkdownIt, Token } from "markdown-it";

/**
 * What GFM has that markdown-it lacks: task lists, whose items start with a `task_checkbox` token with `checked` in its
 * meta, and links after `www.`, which need `linkify`. A plugin of markdown-it, which runs in the browser too.
 */
export function gfm(md: MarkdownIt): void {
  // The extended autolinks of GFM after `www.`, where a fuzzy link of linkify would link names like `main.rs`.
  md.linkify.add("www.", {
    validate: (text, pos) => {
      const tail = text.slice(pos);
      const domain = /^[\w-]+(?:\.[\w-]+)+/.exec(tail)?.[0];
      if (!domain) return 0;

      // GFM's last two labels of a domain have no underscore.
      const labels = domain.split(".");
      if (labels.at(-1)!.includes("_") || labels.at(-2)!.includes("_")) return 0;

      const link = domain + (/^[/?#][^\s<]*/.exec(tail.slice(domain.length))?.[0] ?? "");
      // Trailing punctuation, and a `)` without its `(`, aren't part of the link.
      let unmatched = 0;
      for (const char of link) {
        if (char === ")") unmatched++;
        else if (char === "(") unmatched--;
      }

      let end = link.length;
      while (end > 0) {
        const last = link[end - 1]!;
        if (last === ")" && unmatched > 0) unmatched--;
        else if (!/[?!.,:*_~'"]/.test(last)) break;
        end--;
      }

      return end;
    },
    normalize: (match) => {
      match.url = `http://${match.url}`;
    },
  });

  // The items that start with `[ ]` or `[x]` are task items, with the classes GFM gives them.
  md.core.ruler.push("gfm_task_lists", (state) => {
    const { tokens } = state;
    const lists: Token[] = [];

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (token.type.endsWith("_list_open")) lists.push(token);
      else if (token.type.endsWith("_list_close")) lists.pop();
      if (token.type !== "list_item_open" || tokens[i + 1]?.type !== "paragraph_open") continue;
      const text = tokens[i + 2]?.children?.[0];
      const task = text?.type === "text" ? /^\[([ xX])\][ \t]+/.exec(text.content) : null;
      if (!task) continue;
      text!.content = text!.content.slice(task[0].length);
      token.attrJoin("class", "task-list-item");

      const box = new state.Token("task_checkbox", "input", 0);
      box.meta = { checked: task[1] !== " " };
      tokens[i + 2]!.children!.unshift(box);

      const list = lists.at(-1);
      if (list && !list.attrGet("class")) list.attrSet("class", "contains-task-list");
    }
  });
  md.renderer.rules.task_checkbox = (tokens, i) =>
    `<input type="checkbox" disabled${tokens[i]!.meta?.checked ? " checked" : ""} /> `;
}
