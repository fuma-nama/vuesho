import { inject, type InjectionKey } from "vue";

type ChangeListener = (v: string) => void;
export const listeners = new Map<string, Set<ChangeListener>>();

export interface TabsContextType {
  valueToIdMap: Map<string, string>;
  /**
   * The tab panels by value. Each gives its element while it is in the DOM.
   *
   * Only panels that stay in the DOM (like with `forceMount`) have one while hidden, which lets a hash target open its
   * tab.
   */
  panels: Map<string, () => HTMLElement | undefined>;
  triggers: Set<string>;
}

export const TabsKey: InjectionKey<TabsContextType> = Symbol.for("fd-tabs");

export function useTabContext() {
  const ctx = inject(TabsKey, null);
  if (!ctx) throw new Error("You must wrap your component in <Tabs>");
  return ctx;
}
