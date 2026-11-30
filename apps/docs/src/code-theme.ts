import type { Theme } from "@pierre/highlights";

type Palette = Record<
  | "text"
  | "punctuation"
  | "comment"
  | "keyword"
  | "string"
  | "number"
  | "function"
  | "type"
  | "tag"
  | "property",
  string
>;

/**
 * A code theme from the colors of `theme.css`: keywords in patina, strings in copper, comments in the muted gray of the
 * UI. A scope that isn't listed takes the color of its parent, like `keyword.import` that of `keyword`. Each color has
 * a contrast of at least 4.5:1 on the card color of `theme.css`, the background of code blocks, and on a highlighted
 * line.
 */
function codeTheme(name: string, appearance: "light" | "dark", c: Palette): Theme {
  const syntax: Record<
    string,
    string | { color: string; font_style?: string; font_weight?: number }
  > = {
    primary: c.text,
    variable: c.text,
    embedded: c.text,
    text: c.text,
    punctuation: c.punctuation,
    operator: c.punctuation,
    comment: { color: c.comment, font_style: "italic" },
    predictive: c.comment,
    hint: c.comment,
    keyword: c.keyword,
    preproc: c.keyword,
    string: c.string,
    character: c.string,
    link_uri: c.string,
    "text.literal": c.string,
    number: c.number,
    boolean: c.number,
    constant: c.number,
    enum: c.number,
    variant: c.number,
    symbol: c.number,
    "string.escape": c.number,
    "string.regex": c.number,
    "string.regexp": c.number,
    function: c.function,
    title: c.function,
    link_text: c.function,
    type: c.type,
    namespace: c.type,
    module: c.type,
    attribute: c.type,
    "tag.attribute": c.type,
    label: c.type,
    selector: c.type,
    "punctuation.list_marker": c.type,
    tag: c.tag,
    "tag.delimiter": c.punctuation,
    constructor: c.tag,
    property: c.property,
    field: c.property,
    "variable.member": c.property,
    "variable.parameter": c.text,
    "variable.builtin": c.keyword,
    emphasis: { color: c.text, font_style: "italic" },
    "emphasis.strong": { color: c.text, font_weight: 700 },
  };
  return {
    name,
    appearance,
    style: { "editor.foreground": c.text, syntax },
  };
}

export const light = codeTheme("Vuesho Light", "light", {
  text: "#1b2422",
  punctuation: "#474f4e",
  comment: "#5d6564",
  keyword: "#15655d",
  string: "#984a1a",
  number: "#a03f3c",
  function: "#2e5e9a",
  type: "#7a498f",
  tag: "#126b47",
  property: "#2c5c6e",
});

export const dark = codeTheme("Vuesho Dark", "dark", {
  text: "#d6e1df",
  punctuation: "#a4adab",
  comment: "#8c9493",
  keyword: "#70d2c4",
  string: "#ebab79",
  number: "#f69c8d",
  function: "#91bff0",
  type: "#d4ade6",
  tag: "#7ad4a5",
  property: "#a2ccdd",
});
