import { inject, type InjectionKey } from "vue";

export interface AccordionsContextType {
  /** Opens an item. In a multiple accordion, the others stay open. */
  open: (item: string) => void;
}

export const AccordionsKey: InjectionKey<AccordionsContextType> = Symbol.for("fd-api-accordions");

export function useAccordionsContext(): AccordionsContextType {
  return inject(AccordionsKey)!;
}
