import type * as TS from "typescript";
import { loadTypeScript } from "./project";

interface TypeSimplifierContext {
  type: TS.Type;
  checker: TS.TypeChecker;
  location?: TS.Node;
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

/** A port of `get-simple-form.ts` of `fumadocs-typescript` to the JavaScript API of TypeScript. */
export function getSimpleForm(
  type: TS.Type,
  checker: TS.TypeChecker,
  location?: TS.Node,
  options: TypeSimplifierOptions = {},
): string {
  const ts = loadTypeScript();
  const { override, shouldSimplify, noUndefined = false } = options;
  const write = () =>
    checker.typeToString(type, location, ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope);

  if ((type.flags & ts.TypeFlags.Undefined) !== 0 && noUndefined) return "";

  const overridden = override?.({ checker, type, location });
  if (overridden) return overridden;

  if (shouldSimplify && !shouldSimplify({ checker, type, location })) return write();

  const alias = type.aliasSymbol;
  if (alias) {
    const args = type.aliasTypeArguments ?? [];
    if (args.length === 0) return alias.name;

    const next = { ...options, noUndefined: false };
    const simpleArgs = args.map((arg) => getSimpleForm(arg, checker, location, next));
    return `${alias.name}<${simpleArgs.join(", ")}>`;
  }

  if (type.isUnion()) {
    let members = type.types;
    if (noUndefined) {
      members = members.filter((t) => (t.flags & ts.TypeFlags.Undefined) === 0);
      if (members.length === 0) return "undefined";
      if (members.length === 1) return getSimpleForm(members[0]!, checker, location, options);
    }
    if (members.every((t) => (t.flags & ts.TypeFlags.BooleanLiteral) !== 0)) return "boolean";

    return "union";
  }

  if (type.isIntersection()) {
    const types = new Set<string>();
    for (let i = type.types.length - 1; i >= 0; i--) {
      const text = getSimpleForm(type.types[i]!, checker, location, options);
      if (text.length > 0 && text !== "never") types.add(text);
    }

    return [...types].join(" & ");
  }

  const isFunction = () => checker.getSignaturesOfType(type, ts.SignatureKind.Call).length > 0;
  if ((type.flags & ts.TypeFlags.Object) !== 0) {
    if (checker.isTupleType(type)) return "tuple";
    if (checker.isArrayType(type)) return "array";
    if (isFunction()) return "function";
    return "object";
  }

  // `TypeFlags.Primitive` and `TypeFlags.AnyOrUnknown` are internal to TypeScript, so their flags are listed here.
  const { TypeFlags } = ts;
  const plain =
    TypeFlags.StringLike |
    TypeFlags.NumberLike |
    TypeFlags.BigIntLike |
    TypeFlags.BooleanLike |
    TypeFlags.EnumLike |
    TypeFlags.ESSymbolLike |
    TypeFlags.VoidLike |
    TypeFlags.Null |
    TypeFlags.Any |
    TypeFlags.Unknown |
    TypeFlags.Never;
  if ((type.flags & plain) === 0 && isFunction()) return "function";

  return write();
}
