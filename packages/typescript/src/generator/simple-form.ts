import type { Node } from "typescript/ast";
import type { Checker, Type } from "typescript/sync";
import { loadTypeScript } from "./typescript";

interface TypeSimplifierContext {
  type: Type;
  checker: Checker;
  location?: Node;
}

/** How the short type of an entry is written, the one its row shows. */
export interface TypeSimplifierOptions {
  /** Whether a type is written short, like `union` or `object`, or in full. @defaultValue every type is written short */
  shouldSimplify?: (ctx: TypeSimplifierContext) => boolean;
  /** The short type of a type, in place of the one the generator writes; `undefined` keeps it. */
  override?: (ctx: TypeSimplifierContext) => string | undefined;
  /** Leave `undefined` out of a union, as an optional entry has it. */
  noUndefined?: boolean;
}

/** A port of `get-simple-form.ts` of `fumadocs-typescript`. */
export function getSimpleForm(
  type: Type,
  checker: Checker,
  location?: Node,
  options: TypeSimplifierOptions = {},
): string {
  const { SignatureKind, TypeFlags, TypeFormatFlags } = loadTypeScript();
  const { override, shouldSimplify, noUndefined = false } = options;
  const write = () =>
    checker.typeToString(type, location, TypeFormatFlags.UseAliasDefinedOutsideCurrentScope);

  if ((type.flags & TypeFlags.Undefined) !== 0 && noUndefined) return "";

  const overridden = override?.({ checker, type, location });
  if (overridden) return overridden;

  if (shouldSimplify && !shouldSimplify({ checker, type, location })) return write();

  const alias = type.getAliasSymbol();
  if (alias) {
    const args = type.getAliasTypeArguments();
    if (args.length === 0) return alias.name;

    const next = { ...options, noUndefined: false };
    const simpleArgs = args.map((arg) => getSimpleForm(arg, checker, location, next));
    return `${alias.name}<${simpleArgs.join(", ")}>`;
  }

  if (type.isUnionType()) {
    let members = type.getTypes();
    if (noUndefined) {
      members = members.filter((t) => (t.flags & TypeFlags.Undefined) === 0);
      if (members.length === 0) return "undefined";
      if (members.length === 1) return getSimpleForm(members[0]!, checker, location, options);
    }
    if (members.every((t) => (t.flags & TypeFlags.BooleanLiteral) !== 0)) return "boolean";

    return "union";
  }

  if (type.isIntersectionType()) {
    const members = type.getTypes();
    const types = new Set<string>();
    for (let i = members.length - 1; i >= 0; i--) {
      const text = getSimpleForm(members[i]!, checker, location, options);
      if (text.length > 0 && text !== "never") types.add(text);
    }

    return [...types].join(" & ");
  }

  const isFunction = () => checker.getSignaturesOfType(type, SignatureKind.Call).length > 0;
  if (type.isObjectType()) {
    if (checker.isTupleType(type)) return "tuple";
    if (checker.isArrayType(type)) return "array";
    if (isFunction()) return "function";
    return "object";
  }

  // The types that are no function, whose call signatures aren't asked for.
  const plain =
    TypeFlags.StringLike |
    TypeFlags.NumberLike |
    TypeFlags.BigIntLike |
    TypeFlags.BooleanLike |
    TypeFlags.EnumLike |
    TypeFlags.ESSymbolLike |
    TypeFlags.VoidLike |
    TypeFlags.Null |
    TypeFlags.AnyOrUnknown |
    TypeFlags.Never;
  if ((type.flags & plain) === 0 && isFunction()) return "function";

  return write();
}
