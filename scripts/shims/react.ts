/**
 * Stands in for `react` and `react/jsx-runtime` in the parts of Fumadocs that the packages bundle, since a site installs
 * no React. The content loader and the source of Notion reach it only for `cache()`, the request memoization of server
 * components, which Vue has no equivalent of. The other parts import hooks, components or JSX beside what they bundle,
 * which are left out of the bundle or never called.
 */
function absent(): never {
  throw new Error("React is not available in Vuesho.");
}

export function cache<T extends (...args: never[]) => unknown>(fn: T): T {
  return fn;
}

/** A module calls this when it loads, for the context of its hooks. It has no side effects, so the bundler drops the call. */
/* @__NO_SIDE_EFFECTS__ */
export function createContext(): undefined {
  return undefined;
}

export const use = absent;
export const useCallback = absent;
export const useEffect = absent;
export const useMemo = absent;
export const useRef = absent;
export const useState = absent;
export const jsx = absent;
export const cloneElement = absent;
export const isValidElement = absent;

// The types that the bundled declarations of Fumadocs name. A site has no React, so a node can be any value.
export type ReactNode = unknown;
export type ComponentType<_P = {}> = unknown;
export type ComponentProps<_T> = Record<string, unknown>;
export interface RefObject<T> {
  current: T;
}
export namespace JSX {
  export type IntrinsicElements = Record<string, Record<string, unknown>>;
}
