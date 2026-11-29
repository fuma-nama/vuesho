// Rules of Vue's templates that the compiler of Markdown and the build read, and the server's outputs of a page. The one
// that Vue marks `@private` in `@vue/shared` 3.5, `camelize`, is copied as Vue has it.
//! MIT License, Copyright (c) 2018-present, Yuxi (Evan) You and Vue contributors.

/** The name Vue gives a prop, so `my-param` is `myParam`. */
export const camelize = (name: string) =>
  name.replace(/-\w/g, (match) => match.slice(1).toUpperCase());

/**
 * The tags of Vue's built-in components, which a template names without an import (`isCoreComponent` of
 * `@vue/compiler-core`, `isBuiltInComponent` of `@vue/compiler-dom`).
 */
export const BUILT_IN = new Set(
  "Transition,transition,TransitionGroup,transition-group,BaseTransition,base-transition,KeepAlive,keep-alive,Teleport,teleport,Suspense,suspense".split(
    ",",
  ),
);

export const isDynamic = (tag: string) => tag === "component" || tag === "Component";

/** As in MDX, a capitalized tag or a member like `Tabs.Tab` is a component. */
export const isComponent = (tag: string) => /^[A-Z]/.test(tag) || tag.includes(".");

/** The void elements of HTML, which have no content and no end tag (`isVoidTag` of `@vue/shared`). */
const VOID = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" "),
);
export const isVoid = (tag: string) => VOID.has(tag.toLowerCase());

export const isElement = (tag: string) =>
  !isComponent(tag) && !isDynamic(tag) && !BUILT_IN.has(tag);
