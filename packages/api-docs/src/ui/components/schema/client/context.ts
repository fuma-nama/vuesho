import { inject, type InjectionKey } from "vue";

export interface TypeContextType {
  open: (name: string, $ref: string) => void;
  isExpanded?: (name: string, $ref: string) => boolean;
}

export const TypeKey: InjectionKey<TypeContextType> = Symbol.for("fd-schema-type");

export function useTypeContext(): TypeContextType {
  return inject(TypeKey)!;
}

export const typeClassName = "font-mono text-xs text-fd-muted-foreground";

export const crumbClassName =
  "truncate rounded-md px-1.5 py-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring data-[state=open]:bg-fd-accent";

export const chevronClassName = "size-3.5 shrink-0 text-fd-muted-foreground/60";

export const scrollMarginClassName = "scroll-mt-[calc(var(--fd-docs-row-3,0px)+1rem)]";

export const tagClassName =
  "rounded-md border bg-fd-secondary px-1.5 py-0.5 text-xs text-fd-secondary-foreground";

export const motionClassNames = {
  forward: "motion-safe:starting:translate-x-6",
  back: "motion-safe:starting:-translate-x-6",
};

export function formatName(name: string): string {
  const match = /^\[(\w+): \w+]$/.exec(name);
  return match ? `[${match[1]}]` : name;
}

export function countCollapsed(copy: HTMLElement, available: number): number {
  const crumbWidths = Array.from(copy.children, (child) => child.getBoundingClientRect().width);
  const menuWidth = crumbWidths.pop()!;
  let total = 0;
  for (const width of crumbWidths) total += width;
  if (total <= available) return 0;

  const crumbsBetweenFirstAndLast = crumbWidths.length - 2;
  let count = 0;
  total += menuWidth;
  while (count < crumbsBetweenFirstAndLast && total > available) {
    count++;
    total -= crumbWidths[count]!;
  }
  return count;
}
