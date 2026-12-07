// `camelize` is copied from `@vue/shared` 3.5, which marks it `@private`.
//! MIT License, Copyright (c) 2018-present, Yuxi (Evan) You and Vue contributors.
export const camelize = (name: string) =>
  name.replace(/-\w/g, (match) => match.slice(1).toUpperCase());

export const BUILT_IN = new Set(
  "Transition,transition,TransitionGroup,transition-group,BaseTransition,base-transition,KeepAlive,keep-alive,Teleport,teleport,Suspense,suspense".split(
    ",",
  ),
);

export const isDynamic = (tag: string) => tag === "component" || tag === "Component";

export const isComponent = (tag: string) => /^[A-Z]/.test(tag) || tag.includes(".");

const VOID = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" "),
);
export const isVoid = (tag: string) => VOID.has(tag.toLowerCase());

export const isElement = (tag: string) =>
  !isComponent(tag) && !isDynamic(tag) && !BUILT_IN.has(tag);
