import { h, type Component } from "vue";
import { matchesType, stringify, type JsonSchema } from "@vuesho/api-docs/json-schema";
import type { TranslateFunction } from "vuesho/ui/translate";
import type { FieldInfo } from "../schema";

export type Schema = Exclude<JsonSchema, boolean>;

/** A segment of the type pill: the type, or an action on the field. */
export const segmentClassName =
  "flex items-center transition-colors not-first:border-s hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:bg-fd-accent focus-visible:outline-hidden data-[state=open]:bg-fd-accent data-[state=open]:text-fd-accent-foreground";

export const rowButtonClassName =
  "flex h-10 w-full items-center gap-2 px-4 text-[0.8125rem] text-fd-muted-foreground transition-colors hover:bg-fd-accent/40 hover:text-fd-accent-foreground focus-visible:bg-fd-secondary focus-visible:text-fd-accent-foreground focus-visible:outline-hidden";

/** A selector of the type of a field, a union member or one of its types, which `TypeSelect` renders. */
export interface TypeSelector {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

export interface CellSelectItem {
  value: string;
  label: string | Component;
  /** Shown under the label in the list. */
  description?: string | Component;
}

export interface Suggestion {
  value: string;
  label: string;
}

export function getType(field: Schema): string | undefined {
  if (typeof field.type === "string") return field.type;
  if (field.properties || field.patternProperties || field.additionalProperties) return "object";
  if (field.items) return "array";
}

export function typeLabel(field: Schema, alias = false): string {
  return field.const !== undefined ? JSON.stringify(field.const) : stringify(field, { alias });
}

/** A union of `const` members is an `enum` whose values are named by their `title`. */
export function isConstUnion(union: readonly JsonSchema[] | undefined): union is Schema[] {
  return (
    union !== undefined &&
    union.length > 0 &&
    union.every((item) => typeof item === "object" && item.const !== undefined)
  );
}

/** The values of a field that renders as a select. */
export function getOptions(field: Schema): { value: unknown; label: string }[] | undefined {
  const union = field.anyOf ?? field.oneOf;
  if (isConstUnion(union))
    return union.map((item) => ({
      value: item.const,
      label: item.title ?? valueLabel(item.const),
    }));

  const values =
    field.const !== undefined
      ? [field.const]
      : (field.enum ?? (field.type === "boolean" ? [true, false] : undefined));
  return values?.map((value) => ({ value, label: valueLabel(value) }));
}

export function getSuggestions(field: Schema): Suggestion[] | undefined {
  const union = field.anyOf ?? field.oneOf;
  if (!union) return;
  const suggestions: Suggestion[] = [];
  let open = false;
  for (const item of union) {
    if (typeof item !== "object") return;
    if (typeof item.const === "string")
      suggestions.push({ value: item.const, label: item.title ?? item.const });
    else if (item.type === "string" && item.const === undefined && item.enum === undefined)
      open = true;
    else return;
  }
  if (open && suggestions.length > 0) return suggestions;
}

export function valueLabel(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function matchesSuggestion(item: Suggestion, query: string): boolean {
  const q = query.toLowerCase();
  return item.value.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
}

/** The member of a union or of a field of several types that `info` chose. */
export function getMember(field: Schema, info: FieldInfo): JsonSchema | undefined {
  const union = info.unionField ? field[info.unionField] : undefined;
  if (union && union.length > 0) return union[info.oneOf];
  if (!Array.isArray(field.type)) return;
  const type = info.selectedType ?? field.type[0]!;
  // The default and the examples of other types aren't values of this one.
  return {
    ...field,
    type,
    default: matchesType(field.default, type) ? field.default : undefined,
    examples: field.examples?.filter((example) => matchesType(example, type)),
  };
}

function formatRange(
  value: string,
  min: number | undefined,
  exclusiveMin: number | undefined,
  max: number | undefined,
  exclusiveMax: number | undefined,
): string | undefined {
  const out: string[] = [];
  if (min !== undefined) out.push(`${min} <=`);
  else if (exclusiveMin !== undefined) out.push(`${exclusiveMin} <`);
  out.push(value);
  if (max !== undefined) out.push(`<= ${max}`);
  else if (exclusiveMax !== undefined) out.push(`< ${exclusiveMax}`);
  if (out.length > 1) return out.join(" ");
}

/** The constraints on the card of a field. A field has a card when it has a description or any of them. */
export function fieldConstraints(
  field: Schema,
  t: TranslateFunction,
): [label: string, value: string][] {
  const constraints: [label: string, value: string][] = [];

  if (field.default !== undefined) constraints.push([t("Default"), JSON.stringify(field.default)]);
  let range = formatRange(
    "value",
    field.minimum,
    field.exclusiveMinimum,
    field.maximum,
    field.exclusiveMaximum,
  );
  if (range) constraints.push([t("Range"), range]);
  range = formatRange("length", field.minLength, undefined, field.maxLength, undefined);
  if (range) constraints.push([t("Length"), range]);
  range = formatRange("items", field.minItems, undefined, field.maxItems, undefined);
  if (range) constraints.push([t("Items"), range]);
  if (field.format && field.format !== "binary") constraints.push([t("Format"), field.format]);
  if (field.pattern) constraints.push([t("Match"), field.pattern]);
  if (field.examples && field.examples.length > 0)
    constraints.push([t("Example"), JSON.stringify(field.examples[0])]);
  return constraints;
}

/** A literal value of an option, as the cell shows it. */
export function literalLabel(label: string): Component {
  return () => h("span", { class: "font-mono text-xs" }, label);
}
