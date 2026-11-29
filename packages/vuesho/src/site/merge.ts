import { isVNode } from "vue";

// A VNode, or a component written as an object, is a value, so two of them never merge.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || isVNode(value)) return false;
  const { setup, render } = value as { setup?: unknown; render?: unknown };
  if (typeof setup === "function" || typeof render === "function") return false;
  const proto = Object.getPrototypeOf(value);

  return proto === Object.prototype || proto === null;
}

const getOwn = (object: Record<string, unknown>, key: string) =>
  Object.hasOwn(object, key) ? object[key] : undefined;

/**
 * Merges the values of layers, like the results of plugins, where a later layer wins, as Vite merges the `config` of its
 * plugins: plain objects merge key by key, and lists concatenate with `joinLists`, or the later one wins.
 */
export function mergeLayers<T extends object>(
  layers: readonly (Partial<T> | undefined)[],
  options?: { joinLists?: boolean },
): Partial<T>;
export function mergeLayers(
  layers: readonly (object | undefined)[],
  { joinLists = false }: { joinLists?: boolean } = {},
): Record<string, unknown> {
  const add = (into: Record<string, unknown>, value: object) => {
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue;

      const current = getOwn(into, key);

      if (isPlainObject(item)) {
        const merged = isPlainObject(current) ? current : {};
        into[key] = merged;
        add(merged, item);
      } else if (joinLists && Array.isArray(current) && Array.isArray(item)) {
        into[key] = [...current, ...item];
      } else {
        into[key] = item;
      }
    }
  };

  const out: Record<string, unknown> = {};
  for (const layer of layers) if (layer) add(out, layer);

  return out;
}
