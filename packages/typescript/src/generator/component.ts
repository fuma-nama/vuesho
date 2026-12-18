import type { Node } from "typescript/ast";
import type { Checker, Project as TsProject, Symbol as TsSymbol, Type } from "typescript/sync";
import { loadTypeScript } from "./typescript";

/** A prop of a component, with its symbol, whose declarations and JSDoc are those of the prop. */
export interface ComponentProp {
  symbol: TsSymbol;
  type: Type;
  required: boolean;
}

/** What a component takes, as the type of its export says. */
export interface Component {
  /** The symbol of its export, an alias resolved. */
  symbol: TsSymbol;
  /** The expression of its export, like `defineComponent({ ... })`. */
  node: Node;
  /** Its props, without the ones Vue gives every component, like `key` and `class`, and the listeners of its events. */
  props: ComponentProp[];
  /** The names of its events, like `click` of the listener `onClick`. */
  events: string[];
  /** The names of its slots. */
  slots: string[];
}

// The interfaces of the props that every component takes, as `vue-component-meta` lists them (`lib/componentMeta.ts`).
const GLOBAL_PROPS = new Set([
  "PublicProps",
  "VNodeProps",
  "ReservedProps",
  "AllowedComponentProps",
  "ComponentCustomProps",
]);

/**
 * Reads the component that `exported` is, `export default` or the declaration of a variable: `$props`, `$emit` and
 * `$slots` of its instance, or the parameters of a functional component. It is `undefined` for an export that is no
 * component.
 */
export function readComponent(project: TsProject, exported: TsSymbol): Component | undefined {
  const { SignatureKind, SymbolFlags, isExportAssignment, isVariableDeclaration } =
    loadTypeScript();
  const { checker } = project;
  const symbol = exported.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
  const declaration = (symbol.valueDeclaration ?? symbol.declarations[0])?.resolve(project);
  const node =
    declaration && isExportAssignment(declaration)
      ? declaration.expression
      : declaration && isVariableDeclaration(declaration)
        ? declaration.initializer
        : undefined;
  if (!node) return;

  const members = readMembers(checker, checker.getTypeAtLocation(node));
  if (!members) return;

  const events: string[] = [];
  const emits = members.emit ? checker.getSignaturesOfType(members.emit, SignatureKind.Call) : [];
  for (const signature of emits) {
    const [event] = signature.getParameters();
    const eventType = event && checker.getTypeOfSymbol(event);
    for (const literal of eventType?.isUnionType() ? eventType.getTypes() : [eventType]) {
      if (literal?.isStringLiteralType()) events.push(literal.value);
    }
  }

  const listeners = new Set(events.map((event) => `on${event[0]!.toUpperCase()}${event.slice(1)}`));
  const props: ComponentProp[] = [];
  for (const prop of members.props ? checker.getPropertiesOfType(members.props) : []) {
    if (listeners.has(prop.name) || isGlobalProp(project, prop)) continue;

    props.push({
      symbol: prop,
      type: checker.getTypeOfSymbolAtLocation(prop, node),
      required: (prop.flags & SymbolFlags.Optional) === 0,
    });
  }

  const slots = members.slots ? checker.getPropertiesOfType(members.slots) : [];
  return { symbol, node, props, events, slots: slots.map((slot) => slot.name) };
}

function readMembers(
  checker: Checker,
  type: Type,
): { props?: Type; emit?: Type; slots?: Type } | undefined {
  const { SignatureKind } = loadTypeScript();
  const typeOf = (owner: Type, name: string) => {
    const property = checker.getPropertyOfType(owner, name);
    return property && checker.getTypeOfSymbol(property);
  };

  for (const signature of checker.getSignaturesOfType(type, SignatureKind.Construct)) {
    const instance = checker.getReturnTypeOfSignature(signature);
    const props = typeOf(instance, "$props");
    if (props) return { props, emit: typeOf(instance, "$emit"), slots: typeOf(instance, "$slots") };
  }

  for (const signature of checker.getSignaturesOfType(type, SignatureKind.Call)) {
    const [props, context] = signature.getParameters();
    if (!props) continue;

    const contextType = context && checker.getTypeOfSymbol(context);
    return {
      props: checker.getTypeOfSymbol(props),
      emit: contextType && typeOf(contextType, "emit"),
      slots: contextType && typeOf(contextType, "slots"),
    };
  }
}

function isGlobalProp(project: TsProject, symbol: TsSymbol): boolean {
  const { isInterfaceDeclaration, isTypeAliasDeclaration } = loadTypeScript();
  for (const handle of symbol.declarations) {
    let parent = handle.resolve(project)?.parent;
    while (parent && !isInterfaceDeclaration(parent) && !isTypeAliasDeclaration(parent)) {
      parent = parent.parent;
    }
    if (parent && GLOBAL_PROPS.has(parent.name.text)) return true;
  }
  return false;
}
