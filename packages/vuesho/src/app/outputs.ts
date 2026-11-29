import {
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  provide,
  type Component,
  type ComponentObjectPropsOptions,
  type ComponentOptions,
  type InjectionKey,
  type PropType,
  type VNode,
} from "vue";
import { slug as githubSlug } from "github-slugger";
import { warn } from "../site/error";
import { appStateKey } from "./composables";

// The components that compiled pages render around their content so that the outputs of a page come from its render:
// the server renders a page's outputs component, whose recorders keep the vnodes the page rendered, which the walk of
// `markdown/outputs-server.ts` reads, and a heading whose id depends on the render takes the id the walk gave it.

/**
 * What a component of the outputs rendered: its content, or each call of its slots, with their props, and the props it
 * receives, as Vue resolves the page's.
 */
export interface Recorded {
  content?: VNode[];
  calls: { name: string; props: unknown; vnodes: VNode[] }[];
  props?: Record<string, unknown>;
}

const records = new WeakMap<object, Recorded>();

/** What a component of the outputs recorded, by the object of its `_r` prop. */
export const getRecord = (key: object): Recorded | undefined => records.get(key);

/** Where the root of an outputs component, a page's or an include's, gives the vnodes of its content. */
export const contentKey: InjectionKey<(vnodes: VNode[]) => void> = Symbol.for("vuesho:outputs");

/** The root of an outputs component, which gives the vnodes of its content to the component around it. */
export const MdRoot = /* @__PURE__ */ defineComponent({
  name: "MdRoot",
  setup(_, { slots }) {
    const giveContent = inject(contentKey);

    return () => {
      const content = slots.default?.() ?? [];
      giveContent?.(content);

      return content;
    };
  },
});

/**
 * The slot calls around the vnodes being created, set while a slot of a component that holds headings runs, which is
 * synchronous: a heading's key takes them when its vnode is created.
 */
const path: string[] = [];

/** The key of an include that a loop or a slot repeats, which the keys of its headings start with. */
const includeKey: InjectionKey<string> = Symbol.for("vuesho:include-key");

/**
 * The key of a heading whose id depends on the render, which the template computes where the heading renders: its place
 * in the page, the keys of the loops and the slot calls around it, after the key of the include it is in. Two headings
 * with one key render the same content.
 */
export const computeHeadingKey = (site: number, loops: readonly unknown[]) =>
  `${inject(includeKey, "")}${site}|${loops.map(String).join(",")}|${path.join("/")}/`;

/**
 * A component of a page's content. In the outputs render, it records each call of the component's slots (`_r`); in
 * both renders, a component whose slots hold headings with keys adds the call to their keys (`_path`).
 */
export const MdComponent = /* @__PURE__ */ defineComponent({
  name: "MdComponent",
  inheritAttrs: false,
  props: {
    /** The component, or the tag of an element, which `<component is>` can name. */
    _md: { type: null as unknown as PropType<Component | string>, required: true },
    _r: Object,
    _path: Boolean,
    /** The tag of the component as the page writes it. */
    _name: String,
    /** The Markdown a rule gives the element, in place of the component's. */
    _markdown: String,
    /** Whether a rule adds the element, which is then its content in the Markdown. */
    _rule: Boolean,
    /** The search records a rule gives the element, in place of its content's. */
    _records: Array,
    /** The key of an include that a loop or a slot repeats. */
    _key: String,
    /** Whether the component is an include, whose content the outputs read. */
    _include: Boolean,
  },
  setup(props, { slots, attrs }) {
    if (props._key !== undefined) provide(includeKey, props._key);

    const record: Recorded = { calls: [] };

    if (props._r) {
      records.set(props._r, record);
      // An include is a component whose root gives its content.
      provide(contentKey, (vnodes) => {
        record.content = vnodes;
      });
    }

    // The props the component receives, which the walk gives its form: a component that declares the same props takes
    // the page's as Vue resolves them, like `true` for a bare attribute of a `Boolean` prop.
    const declared =
      typeof props._md === "string" ? undefined : (props._md as ComponentOptions).props;

    let PropsRecorder: Component | undefined;
    if (props._r && !props._include && declared) {
      PropsRecorder = defineComponent({
        props: declared as ComponentObjectPropsOptions,
        setup(own) {
          record.props = own;
          return () => null;
        },
      });
    }

    return () => {
      if (!props._r && !props._path) return h(props._md, attrs, slots);

      const recordedProps = PropsRecorder && h(PropsRecorder, attrs);

      // The outputs read nothing a component without slots renders, but an include's content, so they leave it out.
      if (props._r && !props._include && Object.keys(slots).length === 0) {
        return recordedProps ?? null;
      }

      const wrapped: Record<string, (props: unknown) => VNode[]> = {};

      for (const name of Object.keys(slots)) {
        wrapped[name] = (own) => {
          if (props._path) {
            // A short hash of the props of the call, as a part of the key of the headings it renders.
            let text: string | undefined;
            try {
              text = JSON.stringify(own);
            } catch {
              // Props that JSON can't hold, like a cycle, leave the calls apart by their order alone.
            }

            // FNV-1a, which gives the server and the browser the same key for the same props.
            const json = text ?? "";
            let hash = 0x811c9dc5;
            for (let i = 0; i < json.length; i++)
              hash = Math.imul(hash ^ json.charCodeAt(i), 0x01000193);

            path.push(`${name}:${text === undefined ? "" : (hash >>> 0).toString(36)}`);
          }

          try {
            const vnodes = slots[name]!(own);
            if (props._r) record.calls.push({ name, props: own, vnodes });
            return vnodes;
          } finally {
            if (props._path) path.pop();
          }
        };
      }

      // An element takes the content of its default slot, and the outputs render the content of an element a rule
      // adds, like code tabs, as their Markdown has it, every tab included.
      if (typeof props._md === "string") return h(props._md, attrs, wrapped.default?.(undefined));
      if (props._rule && props._r) return wrapped.default?.(undefined);

      const rendered = h(props._md, attrs, wrapped);
      return recordedProps ? [recordedProps, rendered] : rendered;
    };
  },
});

/** The ids of a page's headings with keys, as the server gave them, and the instances of each key that claimed one. */
interface HeadingIds {
  ids: Readonly<Record<string, readonly string[]>>;
  claimed: Map<string, Set<number>>;
}

/** The ids that headings without an id from the server took, so two of them don't take one. */
const slugged = new WeakMap<object, Set<string>>();

export const headingIdsKey: InjectionKey<HeadingIds> = Symbol.for("vuesho:heading-ids");

/** The slug of the page's headings, which a heading without an id from the server slugs its text with. */
export const headingSlugKey: InjectionKey<(text: string) => string> =
  Symbol.for("vuesho:heading-slug");

/**
 * A heading whose id depends on the render, which takes the id the server gave its key, claimed once by each instance,
 * so the server and the browser agree whatever order the components render in.
 */
export const MdHeading = /* @__PURE__ */ defineComponent({
  name: "MdHeading",
  props: { _key: { type: String, required: true }, text: { type: String, default: "" } },
  setup(props, { slots }) {
    const pageIds = inject(headingIdsKey, undefined);

    // Each instance of a key claims the first index that no other instance holds.
    const claimed = pageIds?.claimed.get(props._key) ?? new Set<number>();
    pageIds?.claimed.set(props._key, claimed);

    let index = 0;
    while (claimed.has(index)) index++;
    claimed.add(index);
    onBeforeUnmount(() => claimed.delete(index));

    let id = pageIds?.ids[props._key]?.[index];

    if (id === undefined) {
      // A heading the server didn't render, like one that renders once its component is mounted, slugs its text apart
      // from the page's ids.
      const slug = inject(headingSlugKey, githubSlug);

      let takenIds: Set<string> | undefined;
      if (pageIds) {
        takenIds = slugged.get(pageIds) ?? new Set(Object.values(pageIds.ids).flat());
        slugged.set(pageIds, takenIds);
      }

      const base = slug(props.text);
      id = base;
      for (let n = 1; takenIds?.has(id); n++) id = `${base}-${n}`;
      takenIds?.add(id);

      if (import.meta.env.DEV) {
        const page = inject(appStateKey, undefined)?.shown.value?.page.url;
        warn(
          `The heading "${props.text}" of the page "${page ?? ""}" has no id from the server, which didn't render it, so it takes "${id}", and the table of contents doesn't list it.`,
        );
      }
    }

    return () => slots.default?.({ id });
  },
});
