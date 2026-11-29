import type { Component } from "vue";
import type { ObjectNode, TypeNode } from "@vuesho/story/type-tree";
import type { StoryFrameOptions, VariantInfo } from "../ui/provider";

/** The arguments of a story, or of one of its variants. */
export interface StoryArgs {
  /** The values the props and slots start from. A slot goes by its name after `#`, like `#default`. */
  initial?: Record<string, unknown>;
  /** Values the controls can't change. A union keeps the members they match, and a fixed value has no control. */
  fixed?: Record<string, unknown>;
  /** Overrides or transforms the story's generated controls. */
  controls?: {
    /** The controls in place of those made from the types of the component. */
    node?: TypeNode;
    /** Changes the controls made from the types of the component. */
    transform?: (node: ObjectNode) => TypeNode;
  };
}

/**
 * What `<auto-story>` gives `Story` in `generated`: the controls made from the types of the component, and the keys its
 * arguments can set, which are its props and its slots as `#name`, and the attributes of its element that its type
 * takes.
 */
export interface GeneratedControls {
  controls: ObjectNode;
  keys: string[];
  attributes: string[];
}

/** The props of `Story`. */
export interface StoryProps {
  /** The component of the story, which `<auto-story>` imports from `path`. */
  component: Component;
  /** The controls that `<auto-story>`, or `storyPlugin()` for `defineStory()`, makes from the types of the component. */
  generated: string;
  /** The name shown in the story's header. */
  displayName?: string;
  /** The arguments of the component, or its variants, each with its arguments. */
  args?: StoryArgs | (StoryArgs & VariantInfo)[];
  /**
   * Renders the component in an iframe, for a component that fills the viewport, like a layout. `src` is the path of a
   * page of the site, without the base path. The arguments are sent to the frame with `postMessage()`, so they must be
   * serializable.
   */
  frame?: StoryFrameOptions;
}

/**
 * What `storyPlugin()` passes `defineStory()` when the build compiles its call, from the types of the story's
 * component.
 */
export interface GeneratedStory {
  /** The controls, as `generated` of `Story`. */
  controls: string;
  /** The name of the component in the story's Markdown without `displayName`: its export, or else its file. */
  name: string;
  /** The table of the props and slots of the component, with their types, in the story's Markdown. */
  table: string;
}
