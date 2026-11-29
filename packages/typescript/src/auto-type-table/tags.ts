import type { RawTag } from "../generator";

interface ParameterTag {
  name: string;
  description: string;
}

/** The tags of an entry that its row shows, read as `parse-tags.ts` of `fumadocs-typescript` reads them. */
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
      // `@param name - description`
      const separator = text.indexOf("-");
      const paramName = separator === -1 ? text : text.slice(0, separator);
      const description = separator === -1 ? "" : text.slice(separator + 1);
      typed.params ??= [];
      typed.params.push({ name: paramName.trim(), description: description.trim() });
    }
  }

  return typed;
}
