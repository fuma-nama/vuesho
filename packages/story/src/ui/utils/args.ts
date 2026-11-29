// A port of `src/utils/args.ts` of `@fumadocs/story`.
import { isVNode } from "vue";
import { isPlainObject } from "@vuesho/stf";

/** Objects of arguments. Other values, like VNodes, are kept as they are. */
function isArgsObject(value: unknown): value is Record<string, unknown> {
  return isPlainObject(value) && !isVNode(value);
}

/** Copies the objects and arrays of arguments, which the form engine edits in place. */
export function cloneArgs<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => cloneArgs(item)) as T;
  if (!isArgsObject(value)) return value;

  const out: Record<string, unknown> = {};
  for (const key in value) out[key] = cloneArgs(value[key]);
  return out as T;
}

/** Merges the objects of `source` into `target`. Other values of `source` replace them. */
export function mergeArgs(target: unknown, source: unknown): unknown {
  if (!isArgsObject(target) || !isArgsObject(source)) return source;

  const out = { ...target };
  for (const key in source) out[key] = mergeArgs(target[key], source[key]);
  return out;
}

/**
 * The props and the slots that render a component with `args`. An argument named after a slot, like `#default`, holds
 * the content of that slot, as `children` holds the content of a React component.
 */
export function splitArgs(args: Record<string, unknown>): {
  props: Record<string, unknown>;
  slots: Record<string, unknown>;
} {
  const props: Record<string, unknown> = {};
  const slots: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (!key.startsWith("#")) props[key] = value;
    // An unset slot keeps the content the component gives it.
    else if (value !== undefined) slots[key.slice(1)] = value;
  }
  return { props, slots };
}
