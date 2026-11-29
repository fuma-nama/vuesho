import {
  inject,
  shallowRef,
  type ButtonHTMLAttributes,
  type Component,
  type HTMLAttributes,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from "vue";

export type SwipeDirection = "up" | "down" | "left" | "right";

export type TransitionStatus = "starting" | "ending" | undefined;

export interface DrawerStore {
  open: Readonly<Ref<boolean>>;
  mounted: Readonly<Ref<boolean>>;
  transitionStatus: Readonly<Ref<TransitionStatus>>;
  swipeDirection: Readonly<Ref<SwipeDirection>>;
  floatingId: string;
  titleId: Ref<string | undefined>;
  activeTriggerId: Readonly<Ref<string | null>>;
  popupElement: ShallowRef<HTMLElement | null>;
  backdropElement: ShallowRef<HTMLElement | null>;
  /** Whether the popup follows a swipe, which the viewport tracks. */
  swiping: Ref<boolean>;
  setOpen: (open: boolean, triggerId?: string | null) => void;
}

export interface DrawerRootProps {
  /** A handle that opens and closes the drawer, and associates it with detached triggers. */
  handle?: DrawerHandle;
  /**
   * The direction in which the drawer can be swiped to dismiss it.
   * @defaultValue 'down'
   */
  swipeDirection?: SwipeDirection;
}

// `as` is the element or component to render, which `motion-v` also adds to `HTMLAttributes` by augmenting Vue's types.
export interface DrawerTriggerProps extends /* @vue-ignore */ Omit<ButtonHTMLAttributes, "as"> {
  /** The handle of a root that the trigger is outside of. */
  handle?: DrawerHandle;
  /**
   * The element or component to render.
   * @defaultValue 'button'
   */
  as?: string | Component;
  /** Renders the child element instead, with the props of the trigger. The slot receives `{ open }`. */
  asChild?: boolean;
}

export interface DrawerTitleProps extends /* @vue-ignore */ Omit<HTMLAttributes, "as"> {
  /**
   * The element or component to render. It receives the `id` of the title.
   *
   * @defaultValue 'h2'
   */
  as?: string | Component;
}

export const DrawerRootKey: InjectionKey<DrawerStore> = Symbol.for("drawer-root");

export function useDrawerRootContext(): DrawerStore {
  const store = inject(DrawerRootKey, null);
  if (!store)
    throw new Error(
      "Base UI: DrawerRootContext is missing. Drawer parts must be placed within <Drawer.Root>.",
    );
  return store;
}

/**
 * Closes a Drawer from outside and associates detached `Drawer.Trigger` components with a `Drawer.Root`. Create one
 * with `createHandle()` and pass it to the `handle` prop of the root and of the triggers rendered outside of it.
 *
 * `close()` takes effect only while a root using this handle is mounted.
 */
export class DrawerHandle {
  /** The store of the root using this handle, in the browser. */
  readonly store: ShallowRef<DrawerStore | null> = shallowRef(null);

  /** Closes the drawer. */
  close() {
    this.store.value?.setOpen(false);
  }
}

/** Creates a new handle to connect a `Drawer.Root` with detached `Drawer.Trigger` components. */
export function createHandle(): DrawerHandle {
  return new DrawerHandle();
}

export function popupStateAttributes(open: boolean, transitionStatus: TransitionStatus) {
  return {
    "data-open": open ? "" : undefined,
    "data-closed": open ? undefined : "",
    "data-starting-style": transitionStatus === "starting" ? "" : undefined,
    "data-ending-style": transitionStatus === "ending" ? "" : undefined,
  };
}

// The CSS variables of Base UI that the swipe writes. The variables of snap points, nested drawers and the popup's
// height aren't, since the port has neither.
export const DrawerCssVars = {
  swipeMovementX: "--drawer-swipe-movement-x",
  swipeMovementY: "--drawer-swipe-movement-y",
  swipeStrength: "--drawer-swipe-strength",
  swipeProgress: "--drawer-swipe-progress",
} as const;

let drawerSwipeVarsRegistered = false;

/**
 * Removes inheritance of the high-frequency swipe variables, which reduces style recalculation in deep subtrees.
 */
export function removeCSSVariableInheritance() {
  if (drawerSwipeVarsRegistered) return;
  if ("registerProperty" in CSS) {
    for (const name of [DrawerCssVars.swipeMovementX, DrawerCssVars.swipeMovementY]) {
      try {
        CSS.registerProperty({ name, syntax: "<length>", inherits: false, initialValue: "0px" });
      } catch {
        // The property is already registered.
      }
    }
    for (const { name, initialValue } of [
      { name: DrawerCssVars.swipeProgress, initialValue: "0" },
      { name: DrawerCssVars.swipeStrength, initialValue: "1" },
    ]) {
      try {
        CSS.registerProperty({ name, syntax: "<number>", inherits: false, initialValue });
      } catch {
        // The property is already registered.
      }
    }
  }
  drawerSwipeVarsRegistered = true;
}

/**
 * Runs `fn` once the finite animations and transitions of `element` have finished, like `useAnimationsFinished`
 * of Base UI.
 */
export function runOnceAnimationsFinish(
  element: HTMLElement | null,
  fn: () => void,
  signal: AbortSignal,
) {
  if (!element) {
    fn();
    return;
  }

  const finite = () =>
    element.getAnimations().filter((animation) => {
      const timing = animation.effect?.getTiming();
      return timing?.duration !== Infinity && timing?.iterations !== Infinity;
    });

  function exec() {
    Promise.all(finite().map((animation) => animation.finished.then(() => {}))).then(
      () => {
        if (!signal.aborted) fn();
      },
      () => {
        if (signal.aborted) return;
        // An animation is canceled when a property it depends on changes, so wait for the ones that replace it.
        if (finite().some((a) => a.pending || a.playState !== "finished")) {
          exec();
          return;
        }
        fn();
      },
    );
  }

  const frame = requestAnimationFrame(exec);
  signal.addEventListener("abort", () => cancelAnimationFrame(frame), { once: true });
}
