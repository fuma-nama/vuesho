import {
  inject,
  shallowRef,
  watch,
  type Component,
  type ComponentPublicInstance,
  type InjectionKey,
  type Ref,
} from "vue";
import { useDataEngine, useListener } from "@vuesho/stf";
import type { TypeNode } from "@vuesho/story/type-tree";
import { cloneArgs } from "../utils/args";

export interface VariantInfo {
  variant: string;
  description?: string;
}

export interface StoryPreset extends VariantInfo {
  controls: TypeNode;
  defaultValues?: Record<string, unknown>;
}

export interface StoryFrameOptions {
  /** A page of the same origin that renders `StoryFrame`. */
  src: string;
  /**
   * The width of the viewport of the frame, scaled down to fit the panel.
   *
   * @defaultValue 1280
   */
  width?: number;
  /**
   * The height of the viewport of the frame.
   *
   * @defaultValue 800
   */
  height?: number;
  /** Wraps the frame in its default slot, like a window around it. */
  Container?: Component;
}

export interface WithControlProps {
  displayName?: string;
  Component: Component;
  presets: StoryPreset[];
  /** Renders the component in an iframe. */
  frame?: StoryFrameOptions;
}

/** The props of `StoryProvider`, whose default slot renders the story. */
export type StoryProviderProps = WithControlProps;

export interface StoryState {
  presets: Readonly<Ref<StoryPreset[]>>;
  displayName: Readonly<Ref<string | undefined>>;
  Component: Readonly<Ref<Component>>;
  frame: Readonly<Ref<StoryFrameOptions | undefined>>;
  /** The selected preset, `undefined` when the variant doesn't exist. */
  preset: Readonly<Ref<StoryPreset | undefined>>;
  variant: Readonly<Ref<string>>;
  /** Selects a variant, which resets the arguments to its default values. */
  setVariant: (variant: string) => void;
}

export const StoryKey: InjectionKey<StoryState> = Symbol.for("fd-story");

export function useStory(): StoryState {
  const ctx = inject(StoryKey, null);
  if (!ctx) throw new Error("Component must be used under <StoryProvider />");

  return ctx;
}

/**
 * The arguments of the rendered component, debounced so typing doesn't render it again on every keystroke.
 */
export function useStoryArgs(): Readonly<Ref<Record<string, unknown>>> {
  const engine = useDataEngine();
  let timer = 0;
  const args = shallowRef(cloneArgs(engine.value.getData()) as Record<string, unknown>);
  useListener({
    onUpdate() {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(
        () => (args.value = cloneArgs(engine.value.getData()) as Record<string, unknown>),
        100,
      );
    },
  });

  return args;
}

/**
 * A function ref of the iframe for `frame`, which sends the story arguments to `StoryFrame`.
 */
export function useStoryFrame(): (element: Element | ComponentPublicInstance | null) => void {
  const args = useStoryArgs();
  const frame = shallowRef<HTMLIFrameElement | null>(null);
  watch([frame, args], ([iframe, value], _, onCleanup) => {
    if (!iframe) return;
    const send = () =>
      iframe.contentWindow?.postMessage(
        { type: "fumadocs-story:args", args: value },
        location.origin,
      );
    const onMessage = (e: MessageEvent) => {
      if (e.source === iframe.contentWindow && e.data?.type === "fumadocs-story:ready") send();
    };

    window.addEventListener("message", onMessage);
    send();
    onCleanup(() => window.removeEventListener("message", onMessage));
  });

  return (element) => {
    frame.value = element as HTMLIFrameElement | null;
  };
}
