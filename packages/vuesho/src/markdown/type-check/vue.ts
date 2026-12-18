import type { GlobalComponents as VueGlobalComponents } from "vue";

export * from "vue";

/** The components of the pages, which `vuesho prepare` declares by declaration merging. */
export interface PageComponents {}

/** What `vuesho prepare` wrote, which it declares by declaration merging. */
export interface Prepared {}

/** `true` once `vuesho prepare` has written the components of the pages, which each page checks, else the fix. */
export type CheckPrepared = Prepared extends { pageComponents: true }
  ? true
  : "Run `vuesho prepare` before the type check, like `vuesho prepare && tsc --runExternalCode --noEmit`: it writes the components of the pages to `node_modules/.vuesho/page-components.d.ts` beside the `tsconfig.json` of the check.";

/**
 * The components of a page: those of Vue and of the pages, and `<include>`, whose attributes `vuesho/type-check` checks
 * against the props of the file it includes.
 */
export interface GlobalComponents extends VueGlobalComponents, PageComponents {
  include: new <P extends Record<string, unknown>>(props: P) => { $props: P };
}
