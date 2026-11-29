/**
 * Stands in for `undici` in the bundled build of `@scalar/json-magic`, which imports it to fetch only public hosts when
 * `bundle()` is given `blockPrivateNetworks`. `bundle()` of `json-schema/bundle` never gives it, so nothing calls these.
 */
function throwNotBundled(): never {
  throw new Error("undici is not bundled in @vuesho/api-docs.");
}

export const Agent = throwNotBundled;
export const fetch = throwNotBundled;
