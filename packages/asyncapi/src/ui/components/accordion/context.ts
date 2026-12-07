import { inject, type InjectionKey } from "vue";

export interface AccordionsContextType {
  open: (item: string) => void;
}

export const AccordionsKey: InjectionKey<AccordionsContextType> = Symbol.for("fd-api-accordions");

export function useAccordionsContext(): AccordionsContextType {
  return inject(AccordionsKey)!;
}
