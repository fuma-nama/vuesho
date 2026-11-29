import type { CodeBlockProps } from "vuesho/ui/components/codeblock";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { titleBarClassName } from "../../example";

/** Into a nested field, out of it, or to its next or previous sibling. */
export type Motion = "forward" | "back" | "next" | "previous";

export const motionClassNames: Record<Motion, string> = {
  forward: "motion-safe:starting:translate-x-6",
  back: "motion-safe:starting:-translate-x-6",
  next: "motion-safe:starting:translate-y-4",
  previous: "motion-safe:starting:-translate-y-4",
};

export const transitionClassName =
  "motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]";

export const iconButtonClassName = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  "text-fd-muted-foreground [&_svg]:size-3.5",
);

/** A code block that fills its panel. */
export const panelCodeBlock: CodeBlockProps = {
  class: `flex h-full flex-col rounded-none border-0 bg-transparent shadow-none ${titleBarClassName}`,
  viewportProps: { class: "min-h-0 flex-1 max-h-none" },
};

/** A code block on top of a panel. */
export const panelTopCodeBlock: CodeBlockProps = {
  class: `shrink-0 rounded-none border-0 border-b ${titleBarClassName}`,
};

export const crumbClassName =
  "truncate rounded-md px-1.5 py-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring";
