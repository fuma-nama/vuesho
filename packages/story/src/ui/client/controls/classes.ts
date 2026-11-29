import { cn } from "cn";

/** Into a nested field, out of it, or to its next or previous sibling. */
export type Motion = "forward" | "back" | "next" | "previous";

export const motionClassNames: Record<Motion, string> = {
  forward: "motion-safe:starting:translate-x-6",
  back: "motion-safe:starting:-translate-x-6",
  next: "motion-safe:starting:translate-y-4",
  previous: "motion-safe:starting:-translate-y-4",
};

export const easing = "motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]";
export const transitionClassName = cn("motion-safe:transition-[opacity,translate]", easing);

export const crumbClassName =
  "truncate rounded-md px-1.5 py-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring";
