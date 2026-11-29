import { type FunctionalComponent, type VNodeChild, h } from "vue";
import type { NodeRenderer, PortableTextComponentProps } from "@portabletext/vue";
import type { PortableTextBlock, TypedObject } from "@portabletext/types";
import { Step, Steps } from "vuesho/ui/components/steps";

// A port of `registry/steps.component.tsx` of the Sanity integration of Fumadocs.

function renderBlocks(blocks: unknown[] | undefined, renderNode: NodeRenderer) {
  return (
    blocks?.map((node, index) =>
      renderNode({ node: node as TypedObject, index, isInline: false, renderNode }),
    ) ?? null
  );
}

const typeComponent = <V>(render: (props: PortableTextComponentProps<V>) => VNodeChild) =>
  ((props: PortableTextComponentProps<V>) => render(props)) as FunctionalComponent<
    PortableTextComponentProps<any>
  >;

export interface StepValue {
  _key?: string;
  _type: "step";
  body?: PortableTextBlock[];
}

export interface StepsValue {
  _type: "steps";
  items?: StepValue[];
}

export const stepsComponents = {
  step: typeComponent<StepValue>(({ value, renderNode }) =>
    h(Step, null, () => renderBlocks(value.body, renderNode)),
  ),
  steps: typeComponent<StepsValue>(({ value, renderNode }) =>
    h(Steps, null, () =>
      value.items?.map((item, index) =>
        h(Step, { key: item._key ?? index }, () => renderBlocks(item.body, renderNode)),
      ),
    ),
  ),
};
