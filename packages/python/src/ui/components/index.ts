// A port of `src/components` of `fumadocs-python`
// (https://github.com/fuma-nama/fumadocs/tree/dev/packages/python/src/components). Its `collapsible.tsx` is a copy of
// the collapsible of Fumadocs UI, whose port in `vuesho/ui/components/ui/collapsible` `PySourceCode` imports.
import { h, type Component, type FunctionalComponent } from "vue";
import type { Highlighter } from "vuesho/highlight";
import PyAttribute from "./PyAttribute.vue";
import PyFunction from "./PyFunction.vue";
import PyFunctionReturn from "./PyFunctionReturn.vue";
import PyParameter from "./PyParameter.vue";

/** The props of a component, without the highlighter, which `createPythonComponents()` gives. */
type Highlighted<C> = C extends new () => { $props: infer P } ? Omit<P, "highlighter"> : never;

/**
 * Creates the components that highlight code, with your own highlighter. The components highlight as they render, so
 * the highlighter has the languages loaded.
 */
export function createPythonComponents({
  highlighter,
}: {
  highlighter: Pick<Highlighter, "codeToHast">;
}) {
  const withHighlighter = <C extends Component>(component: C) => {
    const highlighted: FunctionalComponent<Highlighted<C>> = (props, { slots }) =>
      h(component, { ...props, highlighter }, slots);
    // Its props are every attribute, which the component receives, so none falls through twice.
    highlighted.inheritAttrs = false;
    return highlighted;
  };

  return {
    PyFunction: withHighlighter(PyFunction),
    PyAttribute: withHighlighter(PyAttribute),
    PyParameter: withHighlighter(PyParameter),
    PyFunctionReturn: withHighlighter(PyFunctionReturn),
  };
}

export { default as PyAttributes } from "./PyAttributes.vue";
export { default as PySourceCode } from "./PySourceCode.vue";
export { Tab, Tabs } from "vuesho/ui/components/tabs";
