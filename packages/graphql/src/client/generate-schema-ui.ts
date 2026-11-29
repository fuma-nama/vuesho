// Ported from `packages/graphql/src/utils/generate-schema-ui.tsx` of Fumadocs at `@fumadocs/graphql@0.5.3`.

import { h, markRaw, type VNodeChild } from "vue";
import {
  getNamedType,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isNonNullType,
  isObjectType,
  isRequiredArgument,
  isRequiredInputField,
  isScalarType,
  isSpecifiedScalarType,
  isUnionType,
  resolveSchemaCoordinate,
  type DirectiveNode,
  type GraphQLArgument,
  type GraphQLEnumType,
  type GraphQLInputType,
  type GraphQLSchema,
} from "graphql";
// The icon of the UI of Vuesho, which this module shares rather than generating its own copy.
import { ArrowUpRightIcon } from "../ui/icons";
import type { InfoTag, SchemaData, SchemaUIGeneratedData } from "@vuesho/api-docs/json-schema";
import { getCustomDirectives } from "../schema/schema";
import { printDefaultValue } from "../schema/sdl";
import type { SchemaViewRoot } from "./create-page";

export interface GenerateGraphQLSchemaUIOptions {
  /** The translations of the texts, like `useTranslations().translations` of `vuesho/ui/translate`. */
  translations?: Partial<Record<string, string>>;
  renderMarkdown: (md: string) => VNodeChild;
  /** Renders the custom directives of a type, a field or an argument. */
  renderDirectives: (directives: readonly DirectiveNode[]) => VNodeChild;
  renderEnumValues: (type: GraphQLEnumType) => VNodeChild;
}

/** A type, a field, an input field or an argument. */
type FieldLike = SchemaViewRoot & { name?: string; args?: readonly GraphQLArgument[] };

/**
 * Generates the data of the Schema UI of a field-like root, or of a schema coordinate like `Query.orders`.
 *
 * The schemas are keyed by schema coordinates: `Customer` for a member of a union, `Customer.orders` for a field,
 * `Customer.orders()` for its arguments and `Customer.orders(status:)` for one of them.
 */
export function generateGraphQLSchemaUI(
  schema: GraphQLSchema,
  root: SchemaViewRoot | string,
  {
    translations = {},
    renderMarkdown,
    renderDirectives,
    renderEnumValues,
  }: GenerateGraphQLSchemaUIOptions,
): SchemaUIGeneratedData {
  const t = (text: string) => translations[`${text}(graphql schema ui)`] ?? text;
  // A UI reads only the schemas it shows.
  const refs = new Proxy<Record<string, SchemaData>>(
    {},
    {
      get(generated, key) {
        if (typeof key === "string" && !Object.hasOwn(generated, key)) {
          const data = generate(key);
          if (data) generated[key] = data;
        }
        return Reflect.get(generated, key);
      },
    },
  );
  // Vue never makes them reactive, which would read them all through a proxy of its own.
  markRaw(refs);

  function generate(key: string): SchemaData | undefined {
    // An empty description leaves the type to the page, like on the pages of types.
    if (key === "$root" && typeof root === "object")
      return buildData(root, undefined, root.description === "");

    const coordinate = key.endsWith("()") ? key.slice(0, -2) : key;
    let element;
    try {
      element = resolveSchemaCoordinate(schema, coordinate);
    } catch {
      return;
    }

    if (coordinate !== key) {
      if (element?.kind === "Field") return buildArguments(coordinate, element.field.args);
      return;
    }

    switch (element?.kind) {
      case "NamedType":
        return buildData({ type: element.type });
      case "Field":
        return buildData(element.field, key);
      case "InputField":
        return buildData(element.inputField);
      case "FieldArgument":
        return buildData(element.fieldArgument);
    }
  }

  /**
   * @param coordinate - the schema coordinate of a field, whose arguments open from it
   * @param documented - the page documents the named type
   */
  function buildData(field: FieldLike, coordinate?: string, documented = false): SchemaData {
    const named = getNamedType(field.type);
    // The specification describes the built-in scalars, not the schema.
    const description =
      field.description ?? (isSpecifiedScalarType(named) ? undefined : named.description);
    const defaultText = printDefaultValue(field.default, field.type as GraphQLInputType);
    const directives = getCustomDirectives(field.astNode);
    // Vue renders a VNode in one place only, so a node of the data is a function that renders a new one each time.
    const tags: InfoTag[] = [];

    // The row labels it deprecated, and the reason reads in the same tone.
    if (field.deprecationReason) {
      const reason = field.deprecationReason;
      tags.push({
        node: () =>
          h("div", { class: "w-full prose-no-margin text-yellow-700 dark:text-yellow-400" }, [
            renderMarkdown(reason),
          ]),
      });
    }

    if (defaultText !== undefined) {
      tags.push({ label: t("Default"), value: defaultText });
    }

    if (directives.length > 0) {
      tags.push({ node: () => renderDirectives(directives) });
    }

    if (coordinate && field.args && field.args.length > 0) {
      let names = "";
      for (const arg of field.args) names += names ? `, ${arg.name}` : arg.name;
      tags.push({
        label: t("Arguments"),
        value: names,
        open: { name: `${field.name}(…)`, $ref: `${coordinate}()` },
      });
    }

    if (isEnumType(named)) {
      tags.push({ node: () => renderEnumValues(named) });
    }

    if (isScalarType(named) && named.specifiedByURL) {
      tags.push({
        node: () =>
          h(
            "a",
            {
              href: named.specifiedByURL,
              target: "_blank",
              rel: "noreferrer noopener",
              title: named.specifiedByURL,
              class:
                "not-prose group/spec inline-flex items-center gap-1.5 rounded-md border bg-fd-secondary px-1.5 py-0.5 text-xs text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring",
            },
            [
              t("Specification"),
              h(ArrowUpRightIcon, {
                class:
                  "size-3 transition-transform duration-200 group-hover/spec:-translate-y-px group-hover/spec:translate-x-px motion-reduce:transition-none",
              }),
            ],
          ),
      });
    }

    if (isInputObjectType(named) && named.isOneOf) {
      tags.push({ label: t("Exactly one of"), list: Object.keys(named.getFields()) });
    }

    // The pages of types list the implementations in their usages.
    if (isInterfaceType(named) && !documented) {
      const { objects } = schema.getImplementations(named);

      if (objects.length > 0) {
        tags.push({ label: t("Implemented by"), list: objects.map((item) => item.name) });
      }
    }

    const base = {
      typeName: named.name,
      // The wrapping types collapse into the named type, and the annotation, like `[User!]!`, shows them.
      aliasName: String(field.type),
      deprecated: field.deprecationReason != null,
      description: description ? () => renderMarkdown(description) : undefined,
      infoTags: tags,
    };

    if (isUnionType(named)) {
      return {
        ...base,
        type: "or",
        items: named.getTypes().map((item) => ({ name: item.name, $type: item.name })),
      };
    }

    if (isInputObjectType(named)) {
      return {
        ...base,
        type: "object",
        props: Object.values(named.getFields()).map((item) => ({
          name: item.name,
          $type: `${named.name}.${item.name}`,
          required: !named.isOneOf && isRequiredInputField(item),
        })),
      };
    }

    if (isObjectType(named) || isInterfaceType(named)) {
      return {
        ...base,
        type: "object",
        props: Object.values(named.getFields()).map((item) => ({
          name: item.name,
          $type: `${named.name}.${item.name}`,
          required: isNonNullType(item.type),
        })),
      };
    }

    return { ...base, type: "primitive" };
  }

  /** The arguments of a field, as an object. */
  function buildArguments(coordinate: string, args: readonly GraphQLArgument[]): SchemaData {
    return {
      type: "object",
      typeName: coordinate,
      aliasName: coordinate,
      props: args.map((arg) => ({
        name: arg.name,
        $type: `${coordinate}(${arg.name}:)`,
        required: isRequiredArgument(arg),
      })),
    };
  }

  return { $root: typeof root === "string" ? root : "$root", refs };
}
