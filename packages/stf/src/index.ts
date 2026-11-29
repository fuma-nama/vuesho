/**
 * The hooks of `@fumari/stf` as composables. The values of a form are a reactive object, so a computed or a render
 * observes the fields it reads, where `@fumari/stf` subscribes listeners to each field.
 *
 * @module
 */
import {
  computed,
  defineComponent,
  inject,
  provide,
  reactive,
  toRaw,
  toValue,
  watch,
  type InjectionKey,
  type MaybeRefOrGetter,
  type PropType,
  type Ref,
  type SlotsType,
  type VNode,
} from "vue";

/** The path of a field in the values of a form: the keys of objects and the indexes of arrays. */
export type FieldKey = (string | number)[];

export type DefaultValue<T = unknown> = T | (() => T);

const resolveDefault = <T>(value: DefaultValue<T>): T =>
  typeof value === "function" ? (value as () => T)() : value;

type Container = Record<string | number, unknown>;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;

  const prototype = Object.getPrototypeOf(value);
  return (
    prototype === null ||
    prototype === Object.prototype ||
    Object.getPrototypeOf(prototype) === null
  );
}

/**
 * The value at `key` in `obj`, through its own properties and the items of its arrays. A property is read before it is
 * checked, so a computed that reads a field observes it before it exists.
 */
export function objectGet(obj: unknown, key: FieldKey): unknown {
  let cur = obj;
  for (const prop of key) {
    if (isPlainObject(cur)) {
      const value = cur[prop];
      if (!Object.hasOwn(cur, prop)) return;
      cur = value;
    } else if (typeof prop === "number" && Array.isArray(cur)) {
      cur = cur[prop];
    } else {
      return;
    }
  }

  return cur;
}

/** A key that names a field once, like `_body.n0`. */
export function stringifyFieldKey(fieldKey: FieldKey): string {
  return fieldKey.map((v) => (typeof v === "string" ? `_${v}` : `n${v}`)).join(".");
}

/**
 * Sets an own property of `parent`. Assigning `__proto__` would change the prototype of `parent`, so that key is
 * defined on the object itself, which Vue doesn't observe, as it never observes `__proto__`.
 */
function setOwn(parent: object, key: string | number, value: unknown) {
  if (key === "__proto__" && !Object.hasOwn(parent, key)) {
    Object.defineProperty(toRaw(parent), key, {
      value: toRaw(value),
      writable: true,
      enumerable: true,
      configurable: true,
    });
  } else {
    (parent as Container)[key] = value;
  }
}

interface NamespaceConfig {
  /** Resets the namespace when its form resets. */
  reset?: (ctx: { engine: DataEngine }) => void;
}

/** The values of a form, which its fields read and write by their paths. */
export class DataEngine {
  private readonly state: { data: object };
  readonly namespaces = new Map<string, { engine: DataEngine } & NamespaceConfig>();

  constructor(defaultValues: DefaultValue<object> = {}) {
    this.state = reactive({ data: toRaw(resolveDefault(defaultValues)) });
  }

  /** The values as plain data, which Vue doesn't observe, like the body of a request. */
  getData(): object {
    return toRaw(this.state).data;
  }

  /**
   * Creates a field and the objects and arrays of its path, with `defaultValue`, even `undefined`.
   *
   * @returns the value of the field, which keeps a value it already has
   */
  init(field: FieldKey, defaultValue?: DefaultValue): unknown {
    if (field.length === 0) return this.state.data;
    let parent = this.state.data as Container;

    for (let i = 0; i < field.length; i++) {
      const key = field[i]!;
      const value = Object.hasOwn(parent, key) ? parent[key] : undefined;

      if (i === field.length - 1) {
        if (value !== undefined) return value;
        setOwn(parent, key, resolveDefault(defaultValue));
        return parent[key];
      }
      if (isPlainObject(value) || Array.isArray(value)) {
        parent = value as Container;
        continue;
      }

      setOwn(parent, key, typeof field[i + 1] === "number" ? [] : {});
      if (value !== undefined) {
        console.warn(
          `the original value of field ${field.slice(0, i + 1).join(".")} is overridden, this might be unexpected.`,
        );
      }
      parent = parent[key] as Container;
    }
  }

  /**
   * Deletes a property of an object, or an item of an array, which moves the items after it.
   *
   * @returns the value it had
   */
  delete(key: FieldKey): unknown {
    if (key.length === 0) return;
    const parent = this.get(key.slice(0, -1));
    const prop = key.at(-1)!;

    if (typeof prop === "number" && Array.isArray(parent)) return parent.splice(prop, 1)[0];
    if (isPlainObject(parent) && Object.hasOwn(parent, prop)) {
      const value = parent[prop];
      delete parent[prop];
      return value;
    }
  }

  /** The value of a field, which a computed or a render that reads it observes. */
  get(key: FieldKey): unknown {
    return objectGet(this.state.data, key);
  }

  /**
   * Sets a field whose parent exists.
   *
   * @returns whether the field is set
   */
  update(key: FieldKey, value: unknown): boolean {
    if (key.length === 0) {
      this.state.data = value as object;
      return true;
    }

    const parent = this.get(key.slice(0, -1));
    const prop = key.at(-1)!;

    if (isPlainObject(parent)) setOwn(parent, prop, value);
    else if (typeof prop === "number" && Array.isArray(parent)) parent[prop] = value;
    else return false;

    return true;
  }

  /** A form of its own, which this one keeps under `namespace` and resets with it. */
  namespace(
    namespace: string,
    initialValue?: DefaultValue<object>,
    config?: NamespaceConfig,
  ): DataEngine {
    let child = this.namespaces.get(namespace);
    if (!child) {
      child = { engine: new DataEngine(initialValue), ...config };
      this.namespaces.set(namespace, child);
    } else {
      Object.assign(child, config);
    }

    return child.engine;
  }

  /** Replaces the values, and resets the namespaces. */
  reset(data: object): void {
    this.update([], data);
    for (const { engine, reset } of this.namespaces.values()) reset?.({ engine });
  }
}

export interface Stf {
  dataEngine: DataEngine;
}

const StfKey: InjectionKey<{ dataEngine: Readonly<Ref<DataEngine>> }> = Symbol.for("fd-stf");

export const StfProvider = defineComponent({
  name: "StfProvider",
  props: {
    value: { type: Object as PropType<Stf>, required: true },
  },
  slots: Object as SlotsType<{ default?: () => VNode[] }>,
  setup(props, { slots }) {
    provide(StfKey, { dataEngine: computed(() => props.value.dataEngine) });
    return () => slots.default?.();
  },
});

export function useStf(options: {
  /** The object is modified in place, so pass `structuredClone()` of it to keep the original. */
  defaultValues?: DefaultValue<Record<string, unknown>>;
}): Stf {
  return { dataEngine: new DataEngine(options.defaultValues) };
}

export function useDataEngine(
  instance?: MaybeRefOrGetter<Stf | DataEngine | undefined>,
): Readonly<Ref<DataEngine>> {
  const context = inject(StfKey, null);

  return computed(() => {
    const value = toValue(instance);
    if (value instanceof DataEngine) return value;
    if (value) return value.dataEngine;

    if (!context) {
      throw new Error(
        "[Vuesho] A composable of `@vuesho/stf` is called outside `<StfProvider>` without a form: call it in a component under it, or give it the form of `useStf()`.",
      );
    }
    return context.dataEngine.value;
  });
}

interface ArrayItemInfo {
  field: FieldKey;
  index: number;
}

export function useArray(
  field: MaybeRefOrGetter<FieldKey>,
  options: { defaultValue?: DefaultValue<unknown[]> } = {},
) {
  const engine = useDataEngine();
  // It observes the length of the array, not its items.
  const [items] = useFieldValue(field, {
    defaultValue: options.defaultValue,
    compute(value): ArrayItemInfo[] {
      if (!Array.isArray(value)) return [];

      const parent = toValue(field);
      return Array.from({ length: value.length }, (_, index) => ({
        field: [...parent, index],
        index,
      }));
    },
    // The items change with the length of the array, not with the values of its items.
    isChanged: (prev, next) => prev.length !== next.length,
  });

  return {
    items,
    insertItem(itemValue?: unknown) {
      const value = engine.value.get(toValue(field));
      const index = Array.isArray(value) ? value.length : 0;
      engine.value.init([...toValue(field), index], itemValue);
    },
    removeItem(index: number) {
      engine.value.delete([...toValue(field), index]);
    },
  };
}

type PropertyItemInfo<T> =
  | { kind: "fixed" | "fallback"; field: FieldKey; key: string; info: T }
  | { kind: "pattern"; field: FieldKey; key: string; pattern: string; info: T };

interface UseObjectOptions<T> {
  defaultValue?: DefaultValue<object>;
  /** Ignores the fixed properties unless they are defined. */
  lazy?: boolean;
  properties: Record<string, T>;
  patternProperties?: Record<string, T>;
  fallback?: T;
}

export function useObject<T>(
  field: MaybeRefOrGetter<FieldKey>,
  options: MaybeRefOrGetter<UseObjectOptions<T>>,
) {
  const engine = useDataEngine();
  // It observes the keys of the object, not their values.
  const [objectKeys] = useFieldValue(field, {
    defaultValue: toValue(options).defaultValue,
    compute: (value) => (isPlainObject(value) ? Object.keys(value) : []),
    isChanged: (prev, next) =>
      prev.length !== next.length || prev.some((item, index) => item !== next[index]),
  });

  const properties = computed(() => {
    const { properties: fixed, patternProperties = {}, fallback, lazy } = toValue(options);
    const parent = toValue(field);
    const out: PropertyItemInfo<T>[] = [];
    const unknownKeys = new Set(objectKeys.value);

    for (const [key, info] of Object.entries(fixed)) {
      if (lazy && !unknownKeys.has(key)) continue;
      unknownKeys.delete(key);
      out.push({ kind: "fixed", field: [...parent, key], key, info });
    }

    for (const [pattern, info] of Object.entries(patternProperties)) {
      const regex = RegExp(pattern);
      for (const key of unknownKeys) {
        if (!regex.test(key)) continue;
        unknownKeys.delete(key);
        out.push({ kind: "pattern", field: [...parent, key], key, pattern, info });
      }
    }

    if (fallback) {
      for (const key of unknownKeys) {
        out.push({ kind: "fallback", field: [...parent, key], key, info: fallback });
      }
    }

    return out;
  });

  return {
    properties,
    _objectKeys: objectKeys,
    onAppend(name: string, value?: unknown) {
      name = name.trim();
      if (name.length > 0) engine.value.init([...toValue(field), name], value);
    },
    onDelete(name: string) {
      return engine.value.delete([...toValue(field), name]);
    },
  };
}

/**
 * The value of a field, and its setter. Without `compute`, the value is the one the field holds, as plain data, so an
 * edit inside an object or an array of the field doesn't change it, while setting the field does.
 */
export function useFieldValue<V = unknown>(
  key: MaybeRefOrGetter<FieldKey>,
  options: {
    stf?: MaybeRefOrGetter<Stf | DataEngine | undefined>;
    /** Inits the field with this value, for each field and form the composable reads. */
    defaultValue?: DefaultValue;
    /** Computes the value from the reactive value of the field, observing what it reads. */
    compute?: (currentValue: unknown) => V;
    /** Whether the computed value changed, which keeps the previous one when it didn't. */
    isChanged?: (prev: V, next: V) => boolean;
  } = {},
) {
  const { stf, compute = (value) => toRaw(value) as V, defaultValue, isChanged } = options;
  const engine = useDataEngine(stf);
  const field = computed(() => toValue(key));

  if (defaultValue !== undefined) {
    watch(
      [engine, () => stringifyFieldKey(field.value)],
      () => engine.value.init(field.value, defaultValue),
      { immediate: true },
    );
  }

  const value = computed<V>((previous) => {
    const next = compute(engine.value.get(field.value));
    const unchanged = previous !== undefined && isChanged && !isChanged(previous, next);

    return unchanged ? previous : next;
  });

  return [
    value as Readonly<Ref<V>>,
    (newValue: unknown) => engine.value.update(field.value, newValue),
  ] as const;
}

// The listener of `@fumari/stf` receives the key that changed, and has `onInit` and `onDelete`, which no package of
// Fumadocs passes. Here a computed or a render observes the fields it reads, so a listener only runs an effect of a
// change, like saving the values, and a deep watch tells that the values changed, not which field did.
/** Calls `onUpdate` after a change of the values of the form, or of `field` and what it holds. */
export function useListener(
  listener: MaybeRefOrGetter<{
    /** The field to watch, every field by default. */
    field?: FieldKey;
    stf?: Stf | DataEngine;
    onUpdate: () => void;
  }>,
) {
  const engine = useDataEngine(() => toValue(listener).stf);

  watch(
    () => engine.value.get(toValue(listener).field ?? []),
    () => toValue(listener).onUpdate(),
    { deep: true },
  );
}

export function useNamespace(options: {
  namespace: string;
  initial?: DefaultValue<object>;
  stf?: MaybeRefOrGetter<Stf | DataEngine | undefined>;
}): Readonly<Ref<DataEngine>> {
  const { namespace, stf, initial } = options;
  const engine = useDataEngine(stf);

  return computed(() =>
    engine.value.namespace(namespace, initial, {
      reset: ({ engine }) => engine.update([], resolveDefault(initial)),
    }),
  );
}
