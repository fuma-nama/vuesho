// Ported from `packages/json-schema/src/react/client.tsx` of Fumadocs at `@fumadocs/json-schema@0.3.6`.
import {
  computed,
  defineComponent,
  inject,
  onMounted,
  provide,
  shallowRef,
  watch,
  type ComponentObjectPropsOptions,
  type InjectionKey,
  type PropType,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";
import type { SchemaData, SchemaUIGeneratedData } from "./schema-ui";

export interface SchemaUnion {
  schema: Extract<SchemaData, { type: "or" | "and" }>;
  /** The `$type` of the selected member. */
  value: string;
  select: (value: string) => void;
}

export interface SchemaPathItem {
  /** The property it is opened from. */
  name: string;
  $ref: string;
  /** The unions of `$ref`. Each one after the first is the member selected in the previous one. */
  unions: SchemaUnion[];
  /** The schema to show: the member selected in the last union, or `$ref` itself. */
  schema: SchemaData;
}

export interface SchemaUIState {
  refs: Readonly<Ref<SchemaUIGeneratedData["refs"]>>;
  /** The opened schemas, starting from the root. */
  path: Readonly<Ref<SchemaPathItem[]>>;
  /** Opens the schema `$ref` of the property `name`. */
  open: (name: string, $ref: string) => void;
  /** Goes back to the path item at `index`. */
  back: (index: number) => void;
  /** The property of the last path item that the URL links to. */
  highlighted: Readonly<Ref<string | undefined>>;
  /** Gives the URL that links to the property `name` of the path item at `index`. */
  getLink: (index: number, name: string) => string;
}

export interface SchemaUIProviderProps {
  /** The anchor ID of the root, which links are resolved against. */
  id: string;
  name: string;
  generated: SchemaUIGeneratedData;
}

interface PathEntry {
  name: string;
  $ref: string;
  /** The values of the unions, by depth. */
  selected?: string[];
}

interface State {
  path: PathEntry[];
  highlighted?: string;
}

const SchemaUIKey: InjectionKey<SchemaUIState> = Symbol.for("fd-schema-ui");
/** The roots that already restored their path from the URL. */
const restored = new Set<string>();

/**
 * Holds the state of a Schema UI: the schemas opened from properties, the selected members of unions, and links to
 * properties.
 */
export const SchemaUIProvider = defineComponent({
  name: "SchemaUIProvider",
  props: {
    id: { type: String, required: true },
    name: { type: String, required: true },
    generated: { type: Object as PropType<SchemaUIGeneratedData>, required: true },
  } satisfies ComponentObjectPropsOptions<SchemaUIProviderProps>,
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    const refs = computed(() => props.generated.refs);
    const state = shallowRef<State>({ path: [{ name: props.name, $ref: props.generated.$root }] });
    const setState = (update: (state: State) => State) => {
      state.value = update(state.value);
    };

    function restore() {
      const { id } = props;
      const { $root } = props.generated;
      if (restored.has(id)) return;
      const url = new URL(window.location.href);
      const param = url.searchParams.get("path");
      // The id is compared percent-encoded, like the hash of `getLink()`.
      if (url.hash !== new URL(`#${id}`, url).hash || !param) return;

      const path = decodePath(param);
      if (path[0]!.$ref !== $root || !resolvePath(refs.value, path, setState)) return;

      const highlighted = url.searchParams.get("s-highlight") ?? undefined;
      restored.add(id);
      state.value = { path, highlighted };
      if (!highlighted) document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
    }
    onMounted(restore);
    watch([() => props.id, () => props.generated.$root, refs], restore);

    provide(SchemaUIKey, {
      refs,
      path: computed(() => resolvePath(refs.value, state.value.path, setState)!),
      highlighted: computed(() => state.value.highlighted),
      open: (name, $ref) => setState((s) => ({ path: [...s.path, { name, $ref }] })),
      back: (index) => setState((s) => ({ path: s.path.slice(0, index + 1) })),
      getLink(index, name) {
        const url = new URL(window.location.href);
        url.hash = props.id;
        url.searchParams.set("s-highlight", name);
        url.searchParams.set("path", encodePath(state.value.path.slice(0, index + 1)));
        return url.href;
      },
    });

    return () => slots.default?.();
  },
});

export function useSchemaUI(): SchemaUIState {
  const ctx = inject(SchemaUIKey, null);
  if (!ctx)
    throw new Error(
      "[Vuesho] `useSchemaUI()` is called outside `<SchemaUIProvider>`: call it in a component under it.",
    );

  return ctx;
}

/**
 * Gives the items of `entries`, unless a schema is missing. Schemas are read in the order of the UI, since `refs` may
 * generate a schema only after the one it is opened from.
 */
function resolvePath(
  refs: SchemaUIGeneratedData["refs"],
  entries: PathEntry[],
  setState: (update: (state: State) => State) => void,
): SchemaPathItem[] | undefined {
  const path: SchemaPathItem[] = [];

  for (const [index, entry] of entries.entries()) {
    const unions: SchemaUnion[] = [];
    const values: string[] = [];
    let schema: SchemaData | undefined = refs[entry.$ref];

    while (schema && (schema.type === "or" || schema.type === "and") && schema.items.length > 0) {
      const depth = values.length;
      const selected = entry.selected?.[depth];
      const value: string = (
        schema.items.find((item) => item.$type === selected) ?? schema.items[0]!
      ).$type;

      values.push(value);
      unions.push({
        schema,
        value,
        select: (value) =>
          setState(({ path, highlighted }) => ({
            // The selections of the unions after it belong to the previous member, so they are dropped.
            path: path.with(index, {
              ...path[index]!,
              selected: [...values.slice(0, depth), value],
            }),
            highlighted,
          })),
      });
      schema = refs[value];
    }

    if (!schema) return;
    path.push({ name: entry.name, $ref: entry.$ref, unions, schema });
  }

  return path;
}

function encodePath(path: PathEntry[]): string {
  return path.map((item) => [item.name, item.$ref, ...(item.selected ?? [])].join("\0")).join("|");
}

function decodePath(param: string): PathEntry[] {
  return param.split("|").map((part) => {
    const [name, $ref, ...selected] = part.split("\0") as [string, string, ...string[]];
    return { name, $ref, selected };
  });
}
