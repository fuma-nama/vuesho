// Copied from `packages/asyncapi/src/utils/traits.ts` of Fumadocs at `@fumadocs/asyncapi@0.6.3`.

import { isPlainObject } from "@vuesho/stf";
import { dereference } from "@vuesho/api-docs/json-schema";

/**
 * Merges the traits of an operation or a message: a JSON Merge Patch of each trait in order, then of the object itself,
 * which wins.
 *
 * @see https://github.com/asyncapi/spec/blob/v3.0.0/spec/asyncapi.md#traitsMergeMechanism
 */
export function applyTraits<T extends { traits?: object[] }>(target: T): T {
  if (!target.traits || target.traits.length === 0) return target;
  let result: unknown = {};
  for (const trait of target.traits) result = mergePatch(result, trait);
  const { traits: _applied, ...merged } = mergePatch(result, target) as Record<string, unknown>;

  return merged as T;
}

/** `path` holds the patches being merged, at which a recursive schema stops. */
function mergePatch(target: unknown, patch: unknown, path = new Set<unknown>()): unknown {
  // A Reference Object merges as the object it points to.
  const value = dereference(patch);
  const base = dereference(target);
  if (!isPlainObject(value) || !isPlainObject(base) || base === value || path.has(value))
    return value;

  const result: Record<string, unknown> = { ...base };
  path.add(value);
  for (const key in value) {
    const item = value[key];
    if (item === null) delete result[key];
    else result[key] = key in result ? mergePatch(result[key], item, path) : item;
  }
  path.delete(value);

  return result;
}
