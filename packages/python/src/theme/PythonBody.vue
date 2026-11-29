<script setup lang="ts">
import type { Root } from "hast";
import { h, type FunctionalComponent, type VNodeChild } from "vue";
import {
  a,
  Callout,
  Card,
  Cards,
  h1,
  h2,
  h3,
  h4,
  h5,
  h6,
  img,
  pre,
  table,
} from "vuesho/components";
import { toVNodes } from "vuesho/ui/hast";
import { createPythonComponents, PyAttributes, PySourceCode, Tab, Tabs } from "../ui/components";

/**
 * Renders a page of the API reference with the Markdown elements of `vuesho/components` and the components of
 * `ui/components`, as the renderer of `fumadocs-python` renders its tree with Fumadocs UI's MDX components and its own.
 * The tree has the tags of HTML, in lowercase, and the types that the components highlight, the render of the page
 * highlighted on the server.
 */
const props = defineProps<{ tree: Root; highlighted: Record<string, Root> }>();

const python = createPythonComponents({
  highlighter: {
    codeToHast(code, { lang }) {
      const tree = props.highlighted[`${lang}\n${code}`];
      if (!tree) throw new Error(`The code "${code}" of a Python page isn't highlighted.`);

      return tree;
    },
  },
});

// The items of the tabs are an array of strings, as JSON, which the renderer of the source evaluates.
const tabs: FunctionalComponent<{ items: string }> = ({ items, ...rest }, { slots }) =>
  h(Tabs, { ...rest, items: JSON.parse(items) as string[] }, slots);
tabs.inheritAttrs = false;

const components = {
  a,
  img,
  pre,
  table,
  h1,
  h2,
  h3,
  h4,
  h5,
  h6,
  callout: Callout,
  cards: Cards,
  card: Card,
  tabs,
  tab: Tab,
  pyattributes: PyAttributes,
  pysourcecode: PySourceCode,
  pyfunction: python.PyFunction,
  pyattribute: python.PyAttribute,
  pyparameter: python.PyParameter,
  pyfunctionreturn: python.PyFunctionReturn,
};

function Content(): VNodeChild {
  return toVNodes(props.tree, { components });
}
</script>

<template>
  <Content />
</template>
