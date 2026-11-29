import { inject, type InjectionKey } from "vue";

export interface TypeContextType {
  open: (name: string, $ref: string) => void;
  /** Set for the root property, whose types toggle the card below it. */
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

/** Keeps a target below the sticky headers of docs layouts. */
export const scrollMarginClassName = "scroll-mt-[calc(var(--fd-docs-row-3,0px)+1rem)]";

export const tagClassName =
  "rounded-md border bg-fd-secondary px-1.5 py-0.5 text-xs text-fd-secondary-foreground";

export const motionClassNames = {
  forward: "motion-safe:starting:translate-x-6",
  back: "motion-safe:starting:-translate-x-6",
};

/** Shortens the names of items and additional properties, like `[index]`. */
export function formatName(name: string): string {
  const match = /^\[(\w+): \w+]$/.exec(name);
  return match ? `[${match[1]}]` : name;
}

/** Counts the crumbs after the first one to collapse, measured from the hidden copy of all crumbs. */
export function countCollapsed(copy: HTMLElement, available: number): number {
  const widths = Array.from(copy.children, (child) => child.getBoundingClientRect().width);
  // The menu is measured last.
  const menu = widths.pop()!;
  let total = 0;
  for (const width of widths) total += width;
  if (total <= available) return 0;

  // The crumbs closest to the last one stay.
  let count = 0;
  total += menu;
  while (count < widths.length - 2 && total > available) total -= widths[++count]!;
  return count;
}
