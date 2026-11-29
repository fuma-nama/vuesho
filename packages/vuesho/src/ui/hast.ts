import type { Element, ElementContent, Nodes, Parents } from "hast";
import { Fragment, h, type Component, type IntrinsicElementAttributes, type VNodeChild } from "vue";

// A port of `fumadocs-core/utils/hast-to-jsx`. Vue takes different input than React: attribute names as written in HTML
// (`tabindex`, `stroke-width`) instead of React props, `style` strings as they are, `innerHTML` for
// `dangerouslySetInnerHTML`, and the children of a component as its default slot. The MDX nodes and the `evaluator` of
// the source are left out, because Markdown reaches Vue through its compilers, and what renders hast here (the code of
// a highlighter, search results) has none.

export type Components = {
  [Tag in keyof IntrinsicElementAttributes]: Component | keyof IntrinsicElementAttributes;
};

export interface ToVNodesOptions {
  components?: Partial<Components>;
}

interface State extends ToVNodesOptions {
  components: Partial<Components>;
}

export interface Schema {
  names: Map<string, string>;
  commaSeparated: string[];
}

// The names that `property-information` 7 knows: React props, or attributes when they have `-` or `:` (`stroke-width`,
// `xlink:href`). Capitalized names are `on*` handlers, and `aria` lists the `aria*` properties.
const aria =
  "ActiveDescendant Atomic AutoComplete Busy Checked ColCount ColIndex ColSpan Controls Current DescribedBy Details Disabled DropEffect ErrorMessage Expanded FlowTo Grabbed HasPopup Hidden Invalid KeyShortcuts Label LabelledBy Level Live Modal MultiLine MultiSelectable Orientation Owns Placeholder PosInSet Pressed ReadOnly Relevant Required RoleDescription RowCount RowIndex RowSpan Selected SetSize Sort ValueMax ValueMin ValueNow ValueText";
const common =
  "role className content crossOrigin download height href hrefLang id lang max media method min name Abort AfterPrint BeforePrint Cancel CanPlay CanPlayThrough Change Click Close Copy CueChange Cut DblClick Drag DragEnd DragEnter DragExit DragLeave DragOver DragStart Drop DurationChange Emptied Ended Error Focus HashChange Input Invalid KeyDown KeyPress KeyUp Load LoadedData LoadedMetadata LoadStart Message MouseDown MouseEnter MouseLeave MouseMove MouseOut MouseOver MouseUp Offline Online PageHide PageShow Paste Pause Play Playing PopState Progress RateChange Reset Resize Scroll Seeked Seeking Select Stalled Storage Submit Suspend TimeUpdate Toggle Unload VolumeChange Waiting ping referrerPolicy rel style tabIndex target title type width color event rev version property xlink:actuate xlink:arcrole xlink:href xlink:role xlink:show xlink:title xlink:type xmlns:xlink xmlns xml:base xml:lang xml:space";
export const html: Schema = {
  names: createNames(
    "abbr accept accept-charset accessKey action allow allowFullScreen allowPaymentRequest allowUserMedia alpha alt as async autoCapitalize autoComplete autoFocus autoPlay blocking capture charSet checked cite closedBy colorSpace cols colSpan command commandFor contentEditable controls controlsList coords data dateTime decoding default defer dir dirName disabled draggable encType enterKeyHint fetchPriority form formAction formEncType formMethod formNoValidate formTarget headers hidden high htmlFor http-equiv imageSizes imageSrcSet inert inputMode integrity is isMap itemID itemProp itemRef itemScope itemType kind label language list loading loop low manifest maxLength minLength multiple muted nonce noModule noValidate AuxClick BeforeMatch BeforeToggle BeforeUnload Blur ContextLost ContextMenu ContextRestored FormData LanguageChange LoadEnd MessageError RejectionHandled ScrollEnd SecurityPolicyViolation SlotChange UnhandledRejection Wheel open optimum pattern placeholder playsInline popover popoverTarget popoverTargetAction poster preload readOnly required reversed rows rowSpan sandbox scope scoped seamless selected shadowRootClonable shadowRootCustomElementRegistry shadowRootDelegatesFocus shadowRootMode shadowRootSerializable shape size sizes slot span spellCheck src srcDoc srcLang srcSet start step translate typeMustMatch useMap value wrap writingSuggestions align aLink archive axis background bgColor border borderColor bottomMargin cellPadding cellSpacing char charOff classID clear code codeBase codeType compact declare face frame frameBorder hSpace leftMargin link longDesc lowSrc marginHeight marginWidth noResize noHref noShade noWrap object profile prompt rightMargin rules scheme scrolling standby summary text topMargin valueType vAlign vLink vSpace allowTransparency autoCorrect autoSave credentialless disablePictureInPicture disableRemotePlayback exportParts part prefix results security unselectable",
    false,
  ),
  commaSeparated: ["accept", "coords", "exportparts"],
};
export const svg: Schema = {
  names: createNames(
    "about accent-height accumulate additive alignment-baseline alphabetic amplitude arabic-form ascent attributeName attributeType azimuth bandwidth baseline-shift baseFrequency baseProfile bbox begin bias by calcMode cap-height clip clip-path clipPathUnits clip-rule color-interpolation color-interpolation-filters color-profile color-rendering contentScriptType contentStyleType cursor cx cy d datatype defaultAction descent diffuseConstant direction display dur divisor dominant-baseline dx dy edgeMode editable elevation enable-background end exponent externalResourcesRequired fill fill-opacity fill-rule filter filterRes filterUnits flood-color flood-opacity focusable focusHighlight font-family font-size font-size-adjust font-stretch font-style font-variant font-weight format fr from fx fy g1 g2 glyph-name glyph-orientation-horizontal glyph-orientation-vertical glyphRef gradientTransform gradientUnits handler hanging hatchContentUnits hatchUnits horiz-adv-x horiz-origin-x horiz-origin-y ideographic image-rendering initialVisibility in in2 intercept k k1 k2 k3 k4 kernelMatrix kernelUnitLength keyPoints keySplines keyTimes kerning lengthAdjust letter-spacing lighting-color limitingConeAngle local marker-end marker-mid marker-start markerHeight markerUnits markerWidth mask maskContentUnits mask-type maskUnits mathematical mediaCharacterEncoding mediaContentEncodings mediaSize mediaTime mode nav-down nav-down-left nav-down-right nav-left nav-next nav-prev nav-right nav-up nav-up-left nav-up-right numOctaves observer offset Activate Begin End FocusIn FocusOut MouseWheel Repeat Show Zoom opacity operator order orient orientation origin overflow overlay overline-position overline-thickness paint-order panose-1 path pathLength patternContentUnits patternTransform patternUnits phase pitch playbackOrder pointer-events points pointsAtX pointsAtY pointsAtZ preserveAlpha preserveAspectRatio primitiveUnits propagate r radius refX refY rendering-intent repeatCount repeatDur requiredExtensions requiredFeatures requiredFonts requiredFormats resource restart result rotate rx ry scale seed shape-rendering side slope snapshotTime specularConstant specularExponent spreadMethod spacing startOffset stdDeviation stemh stemv stitchTiles stop-color stop-opacity strikethrough-position strikethrough-thickness string stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width surfaceScale syncBehavior syncBehaviorDefault syncMaster syncTolerance syncToleranceDefault systemLanguage tableValues targetX targetY text-anchor text-decoration text-rendering textLength timelineBegin transformBehavior typeof to transform transform-origin u1 u2 underline-position underline-thickness unicode unicode-bidi unicode-range units-per-em values v-alphabetic v-mathematical vector-effect v-hanging v-ideographic vert-adv-y vert-origin-x vert-origin-y viewBox viewTarget visibility widths word-spacing writing-mode x x1 x2 xChannelSelector x-height y y1 y2 yChannelSelector z zoomAndPan",
    true,
  ),
  commaSeparated: ["g1", "g2", "glyph-name"],
};
const tableElements = new Set(["table", "tbody", "thead", "tfoot", "tr"]);
/** Converts hast into Vue nodes, like `toJsxRuntime()` of `hast-util-to-jsx-runtime`, but faster. */
export function toVNodes(tree: Nodes, { components = {} }: ToVNodesOptions = {}): VNodeChild {
  const state: State = { components };
  const result = one(tree, state, html, undefined);
  if (result && typeof result !== "string") return result;
  return h(Fragment, result ? [result] : undefined);
}

function one(node: Nodes, state: State, schema: Schema, key: string | undefined): VNodeChild {
  if (node.type === "element") return element(node, state, schema, key);
  if (node.type === "text") return node.value;
  if (node.type === "root") return create(Fragment, {}, children(node, state, schema), key);
}

function element(
  node: Element,
  state: State,
  parentSchema: Schema,
  key: string | undefined,
): VNodeChild {
  const schema = parentSchema === html && node.tagName.toLowerCase() === "svg" ? svg : parentSchema;
  const props: Record<string, unknown> = {};
  let align: string | undefined;

  for (const name in node.properties) {
    let value: unknown = node.properties[name];
    if (value === null || value === undefined || Number.isNaN(value)) continue;
    if (name === "children" || !Object.hasOwn(node.properties, name)) continue;

    const prop = propertyName(schema, name);
    if (Array.isArray(value)) {
      value = schema.commaSeparated.includes(prop)
        ? // A trailing empty item stays visible, like in `comma-separated-tokens`.
          (value.join(", ") + (value.at(-1) === "" ? ", " : "")).trim()
        : value.join(" ").trim();
    }

    if (prop === "style") {
      // Vue takes the `style` attribute as it is.
      props.style = typeof value === "object" ? value : String(value);
    } else if (
      prop === "align" &&
      typeof value === "string" &&
      (node.tagName === "td" || node.tagName === "th")
    ) {
      align = value;
    } else {
      props[prop] = value;
    }
  }

  if (align) props.style = props.style ? [props.style, { textAlign: align }] : { textAlign: align };

  const type = Object.hasOwn(state.components, node.tagName)
    ? state.components[node.tagName as keyof Components]
    : node.tagName;
  const first = node.children[0];
  // The work per element dominates highlighted code, at render and at hydration, so its spans render as one HTML
  // string, as the source does.
  if (
    typeof type === "string" &&
    first?.type === "element" &&
    first.tagName === "span" &&
    !state.components.span &&
    !tableElements.has(node.tagName)
  ) {
    const html = toHtml(node.children);
    if (html !== undefined) return create(type, { ...props, innerHTML: html }, [], key);
  }
  return create(type, props, children(node, state, schema), key);
}

/** Spans with class, style and `data-*` attributes, and text, as HTML; `undefined` for other content. */
function toHtml(nodes: ElementContent[]): string | undefined {
  let html = "";
  for (const node of nodes) {
    if (node.type === "text") {
      html += escape(node.value);
      continue;
    }
    if (node.type !== "element" || node.tagName !== "span") return;

    html += "<span";
    for (const name in node.properties) {
      const value = node.properties[name];
      if (value === null || value === undefined || Number.isNaN(value) || name === "children")
        continue;
      const attribute = name === "className" ? "class" : name;
      if (attribute !== "class" && attribute !== "style" && !attribute.startsWith("data-")) return;
      if (typeof value !== "string" && typeof value !== "number" && !Array.isArray(value)) return;
      html += ` ${attribute}="${escape(Array.isArray(value) ? value.join(" ").trim() : String(value))}"`;
    }

    const children = toHtml(node.children);
    if (children === undefined) return;
    html += `>${children}</span>`;
  }
  return html;
}

const escapes: Record<string, string> = {
  '"': "&quot;",
  "&": "&amp;",
  "'": "&#x27;",
  "<": "&lt;",
  ">": "&gt;",
};

function escape(value: string): string {
  return value.replace(/["&'<>]/g, (char) => escapes[char]!);
}

function children(node: Parents, state: State, schema: Schema): VNodeChild[] {
  const out: VNodeChild[] = [];
  const table = node.type === "element" && tableElements.has(node.tagName);
  let counts: Map<string, number> | undefined;

  for (const child of node.children) {
    let result: VNodeChild;
    if (child.type === "text") {
      result = child.value;
    } else {
      let key: string | undefined;
      const name = child.type === "element" ? child.tagName : undefined;
      if (name) {
        counts ??= new Map();
        const count = counts.get(name) ?? 0;
        key = `${name}-${count}`;
        counts.set(name, count + 1);
      }

      result = one(child, state, schema, key);
      if (result === undefined) continue;
    }
    // Skip white space in tables, which the HTML parser drops.
    if (table && typeof result === "string" && isWhitespace(result)) continue;
    out.push(result);
  }

  return out;
}

function create(
  type: unknown,
  props: Record<string, unknown>,
  list: VNodeChild[],
  key: string | undefined,
): VNodeChild {
  const own = key === undefined ? props : { ...props, key };
  const component = type as Parameters<typeof h>[0];
  if (typeof type === "string" || type === Fragment) return h(component, own, list);
  return list.length > 0 ? h(component, own, { default: () => list }) : h(component, own);
}

/**
 * Maps known names to the attributes of Vue. HTML attributes are case-insensitive and written in lowercase, while SVG
 * attributes keep their case when `caseSensitive` is set. Handlers keep their React names, which Vue uses too.
 */
function createNames(list: string, caseSensitive: boolean): Map<string, string> {
  const names = new Map([["class", "class"]]);
  for (const name of aria.split(" ")) {
    const prop = `aria-${name.toLowerCase()}`;
    names.set(prop, prop).set(`aria${name}`, prop).set(`aria${name.toLowerCase()}`, prop);
  }

  add(common, false);
  add(list, caseSensitive);
  function add(list: string, caseSensitive: boolean) {
    for (let name of list.split(" ")) {
      const handler = name.charCodeAt(0) < 97;
      if (handler) name = `on${name}`;
      const prop = name.replace(/[-:](.)/g, (_, char: string) => char.toUpperCase());
      const attribute =
        prop === "className"
          ? "class"
          : prop === "htmlFor"
            ? "for"
            : handler || caseSensitive
              ? name
              : name.toLowerCase();
      names.set(name, attribute).set(prop, attribute).set(prop.toLowerCase(), attribute);
    }
  }
  return names;
}

/** Returns the Vue attribute of a hast property name, like `find()` of `property-information`. */
export function propertyName({ names }: Schema, name: string): string {
  if (name.startsWith("data-")) return name;
  return names.get(name) ?? names.get(name.toLowerCase()) ?? dataName(name);
}

function dataName(name: string): string {
  if (name.charCodeAt(4) === 45 || /-[a-z]/.test(name)) return name;
  if (!/^data[-\w.:]+$/i.test(name)) return name;

  const rest = name.slice(4).replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
  return rest.charCodeAt(0) === 45 ? `data${rest}` : `data-${rest}`;
}

/** Whether the text is inter-element white space, as `hast-util-whitespace` checks it. */
function isWhitespace(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code !== 32 && code !== 9 && code !== 10 && code !== 12 && code !== 13) return false;
  }
  return true;
}
