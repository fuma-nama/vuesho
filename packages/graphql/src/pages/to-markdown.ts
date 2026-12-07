// Copied from `packages/graphql/src/utils/to-markdown.ts` of Fumadocs.

import {
  getNamedType,
  isInterfaceType,
  isObjectType,
  isRequiredArgument,
  isSpecifiedScalarType,
  type GraphQLNamedType,
  type GraphQLSchema,
} from "graphql";
import { md } from "vuesho/client";
import { idToTitle } from "@vuesho/api-docs";
import { generateOperationExample, type OperationExample } from "../examples/generate";
import { getTypeUsages, getUnions, type FieldRef, type OperationRef } from "../schema/schema";
import { printDefaultValue, printDefinition } from "../schema/sdl";
import type { GraphQLPageProps } from "./builder";

export function toMarkdown(
  page: Omit<GraphQLPageProps, "schema">,
  schema: GraphQLSchema,
  examples: Record<string, OperationExample[]> = {},
): string {
  const heading = page.showTitle ? "###" : "##";
  const out: string[] = [];
  const printed = new Set<GraphQLNamedType>();
  for (const item of page.items ?? []) {
    const type = item.type === "type" && schema.getType(item.name);
    if (type) printed.add(type);
  }
  const operationCoordinate = (ref: OperationRef) =>
    `${schema.getRootType(ref.kind)!.name}.${ref.name}`;
  const fieldCoordinate = (ref: FieldRef) => `${ref.parent}.${ref.field}`;

  for (const item of page.items ?? []) {
    if (item.type === "type") {
      const type = schema.getType(item.name);
      if (!type) continue;

      if (page.showTitle) out.push(`## ${type.name}`);
      out.push(md.fence(printDefinition(type, { descriptions: true }), "graphql").trim());

      const usages = getTypeUsages(schema, type.name);
      let lines = "";
      const usage = (label: string, names: string) => {
        if (names) lines += `${lines && "\n"}- ${label}: ${names}`;
      };
      usage("Returned by", inlineCode(usages.returnedBy, operationCoordinate));
      usage("Input for", inlineCode(usages.inputFor, operationCoordinate));
      usage("Field of", inlineCode(usages.memberOf, fieldCoordinate));
      usage("Argument of", inlineCode(usages.argumentOf, fieldCoordinate));
      if (isInterfaceType(type)) {
        usage(
          "Implemented by",
          inlineCode(schema.getImplementations(type).objects, (o) => o.name),
        );
      }
      if (isObjectType(type)) {
        usage(
          "Member of",
          inlineCode(getUnions(schema, type), (u) => u.name),
        );
      }
      if (lines) out.push(lines);
      continue;
    }

    const root = schema.getRootType(item.kind);
    const field = root?.getFields()[item.name];
    if (!root || !field) continue;

    if (page.showTitle) out.push(`## ${idToTitle(field.name)}`);
    if (page.showDescription && field.description) out.push(field.description);
    if (field.deprecationReason != null) out.push(`Deprecated: ${field.deprecationReason}`);

    let params = "";
    let lines = "";
    for (const arg of field.args) {
      const value = printDefaultValue(arg.default, arg.type);
      params += `${params && ", "}${arg.name}: ${arg.type}`;
      let notes = md.code(String(arg.type));
      if (isRequiredArgument(arg)) notes += ", required";
      if (value !== undefined) {
        params += ` = ${value}`;
        notes += `, default ${md.code(value)}`;
      }

      let text = arg.description ?? "";
      if (arg.deprecationReason != null) {
        if (text && !/[.!?]$/.test(text)) text += ".";
        text += `${text && " "}Deprecated: ${arg.deprecationReason}`;
      }
      lines += `${lines && "\n"}- ${md.code(arg.name)} (${notes})${text && `: ${text}`}`;
    }
    const signature = `${field.name}${params && `(${params})`}: ${field.type}`;
    out.push(md.fence(`type ${root.name} {\n  ${signature}\n}`, "graphql").trim());
    if (lines) out.push(`${heading} Arguments`, lines);

    const returnType = getNamedType(field.type);
    const description = isSpecifiedScalarType(returnType) ? undefined : returnType.description;
    out.push(
      `${heading} Returns`,
      `${md.code(String(field.type))}${description ? `: ${description}` : ""}`,
    );

    let sdl = "";
    const addType = (type: GraphQLNamedType) => {
      if (printed.has(type) || isSpecifiedScalarType(type)) return;
      printed.add(type);
      sdl += `${sdl && "\n\n"}${printDefinition(type, { descriptions: true })}`;
    };
    addType(returnType);
    for (const arg of field.args) addType(getNamedType(arg.type));
    if (sdl) out.push(`${heading} Types`, md.fence(sdl, "graphql").trim());

    let list = examples[`${item.kind}:${item.name}`];
    if (!list) {
      const generated = generateOperationExample(schema, item);
      list = generated ? [generated] : [];
    }
    if (list.length > 0) out.push(`${heading} ${list.length > 1 ? "Examples" : "Example"}`);
    for (const example of list) {
      if (example.name) out.push(`${heading}# ${example.name}`);
      if (example.description) out.push(example.description);
      out.push(md.fence(example.query, "graphql").trim());
      if (example.variables) out.push("Variables:", toJsonBlock(example.variables));
      out.push("Response:", toJsonBlock(example.response));
    }
  }

  return out.join("\n\n");
}

const toJsonBlock = (value: unknown) => md.fence(JSON.stringify(value, null, 2), "json").trim();

function inlineCode<T>(items: readonly T[], toText: (item: T) => string): string {
  return items.map((item) => md.code(toText(item))).join(", ");
}
