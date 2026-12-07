import type { RawTag } from "../generator";

interface ParameterTag {
  name: string;
  description: string;
}

interface TypedTags {
  default?: string;
  params?: ParameterTag[];
  returns?: string;
}

export function parseTags(tags: RawTag[]): TypedTags {
  const typed: TypedTags = {};
  for (const { name, text } of tags) {
    if (name === "default" || name === "defaultValue") typed.default = text;
    else if (name === "returns") typed.returns = text;
    else if (name === "param") {
      // `@param name description` or `@param name - description`
      const [, paramName = "", description = ""] =
        /^\s*(\S*)\s*(?:-(?:\s+|$))?(.*)$/s.exec(text) ?? [];
      typed.params ??= [];
      typed.params.push({ name: paramName, description: description.trim() });
    }
  }

  return typed;
}
