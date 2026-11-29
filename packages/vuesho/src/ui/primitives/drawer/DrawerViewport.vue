<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  useTemplateRef,
  watch,
  type HTMLAttributes,
} from "vue";
import {
  DrawerCssVars,
  popupStateAttributes,
  useDrawerRootContext,
  type SwipeDirection,
} from "./context";
import {
  contains,
  findScrollableTouchTarget,
  getDisplacement,
  getElementAtPoint,
  isElement,
  useSwipeDismiss,
  type ScrollAxis,
} from "./swipe";

/**
 * A positioning container for the popup. It renders a `<div>` element, and handles the swipe that dismisses the drawer
 * and the touch scrolling while it is open.
 */
defineProps</* @vue-ignore */ HTMLAttributes>();

const MIN_SWIPE_THRESHOLD = 10;
const FAST_SWIPE_VELOCITY = 0.5;
const AXIS_LOCK_SLOP = 6;
const AXIS_LOCK_BIAS = 2;
const SWIPE_IGNORE_SELECTOR = "[data-base-ui-swipe-ignore]";
const DRAWER_CONTENT_SELECTOR = "[data-drawer-content]";
const AXIS_SWIPE_IGNORE_SELECTORS: Record<ScrollAxis, string> = {
  horizontal: '[data-base-ui-swipe-ignore="x"]',
  vertical: '[data-base-ui-swipe-ignore="y"]',
};

interface TouchScrollState {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startedInPopup: boolean;
  scrollTarget: Element | null;
  hasCrossAxisGestureTarget: boolean;
  allowSwipe: boolean | null;
  preserveNativeCrossAxisScroll: boolean;
  drawerAxisAttributed: boolean;
}

const { open, transitionStatus, swipeDirection, swiping, popupElement, backdropElement, setOpen } =
  useDrawerRootContext();
const element = useTemplateRef<HTMLElement>("element");

const scrollAxis = computed<ScrollAxis>(() =>
  swipeDirection.value === "left" || swipeDirection.value === "right" ? "horizontal" : "vertical",
);
const crossScrollAxis = computed<ScrollAxis>(() =>
  scrollAxis.value === "vertical" ? "horizontal" : "vertical",
);
const stateAttributes = computed(() => popupStateAttributes(open.value, transitionStatus.value));
const style = computed(() => ({ pointerEvents: open.value ? undefined : ("none" as const) }));

// A swipe release starts the ending style before the root does, so the popup doesn't look stuck before its closing
// transition. Reopening removes it.
function clearSwipeRelease() {
  popupElement.value?.removeAttribute("data-ending-style");
}

function setSwipeProgress(progress: number) {
  const shown = open.value && progress > 0 ? progress : 0;
  backdropElement.value?.style.setProperty(DrawerCssVars.swipeProgress, `${shown}`);
}

/** The text selection's ends, as elements. */
function selectedElements(selection: Selection) {
  const elementOf = (node: Node | null) => (isElement(node) ? node : node?.parentElement);
  return [elementOf(selection.anchorNode), elementOf(selection.focusNode)];
}

let touchScrollState: TouchScrollState | null = null;
let ignoreTouchSwipe = false;
let lastPointerType = "";
let ignoreNextTouchStartFromPen = false;

const swipe = useSwipeDismiss({
  direction: () => swipeDirection.value,
  element: () => popupElement.value,
  swiping,
  movementCssVars: { x: DrawerCssVars.swipeMovementX, y: DrawerCssVars.swipeMovementY },
  onSwipeStart(event) {
    if ("touches" in event || (event as PointerEvent).pointerType === "touch") return;
    // a text selection in the popup would follow the pointer
    const popup = popupElement.value;
    const selection = document.getSelection();
    if (!popup || !selection || selection.isCollapsed) return;
    if (!selectedElements(selection).some((element) => contains(popup, element))) return;
    selection.removeAllRanges();
  },
  swipeThreshold: ({ element, direction }) => getBaseSwipeThreshold(element, direction),
  canStart(position, details) {
    const popup = popupElement.value;
    if (!popup) return false;
    const nativeEvent = details.nativeEvent as PointerEvent | TouchEvent;
    const touchLike = "touches" in nativeEvent || nativeEvent.pointerType === "touch";
    const touchState = touchLike ? touchScrollState : null;
    const elementAtPoint = getElementAtPoint(popup.getRootNode(), position.x, position.y);
    // Activation can be deferred until after a touch that started inside has left the popup.
    if (!touchState?.startedInPopup && !contains(popup, elementAtPoint)) return false;
    if (touchLike && shouldIgnoreSwipeForTextSelection(popup)) return false;
    // Over a cross-axis gesture target, stay pending until the drawer axis wins the gesture.
    if (
      touchState?.hasCrossAxisGestureTarget &&
      !touchState.drawerAxisAttributed &&
      touchState.allowSwipe !== true
    ) {
      return false;
    }
    return true;
  },
  onProgress: setSwipeProgress,
  onRelease({ deltaX, deltaY, direction, velocityX, velocityY }) {
    const popup = popupElement.value;
    if (!popup || !direction) {
      clearSwipeRelease();
      return undefined;
    }
    const directionalDelta = getDisplacement(direction, deltaX, deltaY);
    const shouldClose =
      directionalDelta > 0 &&
      (getDisplacement(direction, velocityX, velocityY) >= FAST_SWIPE_VELOCITY ||
        directionalDelta > getBaseSwipeThreshold(popup, direction));
    if (shouldClose) {
      popup.style.removeProperty("transition");
      popup.setAttribute("data-ending-style", "");
    } else {
      clearSwipeRelease();
    }
    return shouldClose;
  },
  onDismiss() {
    setSwipeProgress(0);
    setOpen(false);
  },
});

function resetTouchSwipeState(ignoreSwipe: boolean) {
  ignoreTouchSwipe = ignoreSwipe;
  touchScrollState = null;
}

function resetTouchTrackingState() {
  resetTouchSwipeState(false);
  lastPointerType = "";
  ignoreNextTouchStartFromPen = false;
}

function onPointerDown(event: PointerEvent) {
  lastPointerType = event.pointerType;
  ignoreNextTouchStartFromPen = event.pointerType === "pen";
  if (!open.value) return;
  const currentTarget = event.currentTarget as HTMLElement;
  const elementAtPoint = getElementAtPoint(
    currentTarget.getRootNode(),
    event.clientX,
    event.clientY,
  );
  // A pointer drag captures the pointer on press, so it can't wait to see which axis the gesture takes.
  if (elementAtPoint?.closest(`${SWIPE_IGNORE_SELECTOR},${DRAWER_CONTENT_SELECTOR}`)) return;
  if (event.pointerType === "touch") return;
  swipe.handleStart({ event, currentTarget });
}

function onPointerMove(event: PointerEvent) {
  if (event.pointerType === "touch") return;
  swipe.handleMove({ event, currentTarget: event.currentTarget as HTMLElement });
}

function onPointerEnd(event: PointerEvent) {
  lastPointerType = "";
  if (event.pointerType === "touch") return;
  swipe.handleEnd({ event, currentTarget: event.currentTarget as HTMLElement });
}

function onTouchStart(event: TouchEvent) {
  if (lastPointerType === "pen" && ignoreNextTouchStartFromPen) {
    ignoreNextTouchStartFromPen = false;
    resetTouchSwipeState(false);
    return;
  }
  if (!open.value) {
    resetTouchSwipeState(false);
    return;
  }
  const touch = event.touches[0];
  if (!touch) return;
  if (event.composedPath().some((t) => t instanceof HTMLInputElement && t.type === "range")) {
    resetTouchSwipeState(false);
    return;
  }
  const root = event.currentTarget as HTMLElement;
  const elementAtPoint = getElementAtPoint(root.getRootNode(), touch.clientX, touch.clientY);
  const target = isElement(event.target) ? event.target : root;
  if (!contains(root, target)) {
    resetTouchSwipeState(true);
    return;
  }
  // `x` and `y` hand the touch drags along that axis to the element, and any other value ignores the swipe.
  if (
    elementAtPoint?.closest(
      `${SWIPE_IGNORE_SELECTOR}:not(${AXIS_SWIPE_IGNORE_SELECTORS[crossScrollAxis.value]})`,
    )
  ) {
    resetTouchSwipeState(true);
    return;
  }
  ignoreTouchSwipe = false;
  const scrollTarget = findScrollableTouchTarget(target, root, scrollAxis.value);
  const hasCrossAxisGestureTarget =
    findScrollableTouchTarget(target, root, crossScrollAxis.value) != null ||
    elementAtPoint?.closest(AXIS_SWIPE_IGNORE_SELECTORS[crossScrollAxis.value]) != null;
  let allowSwipe: boolean | null = null;
  if (scrollTarget) {
    allowSwipe = isAtSwipeStartEdge(scrollTarget, scrollAxis.value, swipeDirection.value)
      ? null
      : false;
  }
  touchScrollState = {
    startX: touch.clientX,
    startY: touch.clientY,
    lastX: touch.clientX,
    lastY: touch.clientY,
    startedInPopup: contains(popupElement.value, elementAtPoint),
    scrollTarget,
    hasCrossAxisGestureTarget,
    allowSwipe,
    preserveNativeCrossAxisScroll: false,
    drawerAxisAttributed: false,
  };
  swipe.handleStart({ event, currentTarget: root });
}

function onTouchEnd(event: TouchEvent) {
  resetTouchTrackingState();
  swipe.handleEnd({ event, currentTarget: event.currentTarget as HTMLElement });
}

function processTouchMove(
  event: TouchEvent,
  touchState: TouchScrollState,
  touch: Touch,
  root: HTMLElement,
) {
  const isVertical = scrollAxis.value === "vertical";
  const drawerAxisDelta = isVertical
    ? touch.clientY - touchState.lastY
    : touch.clientX - touchState.lastX;
  // Avoid blocking pinch zoom or text selection adjustments on iOS Safari.
  if (event.touches.length === 2) return;
  if (shouldIgnoreSwipeForTextSelection(root)) return;
  if (shouldYieldTouchMove(touchState, event, touch, isVertical)) return;

  const scrollTarget = touchState.scrollTarget;
  if (
    !scrollTarget ||
    scrollTarget === document.documentElement ||
    scrollTarget === document.body
  ) {
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    swipe.handleMove({ event, currentTarget: root });
    return;
  }
  if (!hasScrollableContentOnAxis(scrollTarget, scrollAxis.value)) {
    // The scroll container doesn't overflow on the drawer axis, so prevent the window from scrolling instead.
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (drawerAxisDelta !== 0) {
    const canSwipeFromScrollEdge = canSwipeFromScrollEdgeOnMove(
      scrollTarget,
      scrollAxis.value,
      swipeDirection.value,
      drawerAxisDelta,
    );
    if (!touchState.allowSwipe) {
      if (event.cancelable && canSwipeFromScrollEdge) {
        touchState.allowSwipe = true;
        event.preventDefault();
      } else {
        touchState.allowSwipe = false;
      }
    } else if (event.cancelable) {
      event.preventDefault();
    }
  }
  if (touchState.allowSwipe === true) {
    event.stopPropagation();
    swipe.handleMove({ event, currentTarget: root });
  }
}

onMounted(() => {
  watch(
    open,
    (value) => {
      if (!value) return;
      swipe.reset();
      clearSwipeRelease();
    },
    { flush: "post" },
  );

  // A non-passive document listener makes all touch scrolling wait on the main thread, so it is added only while open.
  watch(
    open,
    (value, _, onCleanup) => {
      const root = element.value ?? popupElement.value;
      if (!value || !root) return;
      const onTouchMove = (event: TouchEvent) => {
        if (ignoreTouchSwipe) return;
        const touchState = touchScrollState;
        const touch = event.touches[0];
        if (!touch || !touchState) return;
        processTouchMove(event, touchState, touch, root);
        touchState.lastX = touch.clientX;
        touchState.lastY = touch.clientY;
      };
      document.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
      onCleanup(() => document.removeEventListener("touchmove", onTouchMove, { capture: true }));
    },
    { immediate: true },
  );
});

onBeforeUnmount(() => {
  swiping.value = false;
});

function getBaseSwipeSize(element: HTMLElement, direction: SwipeDirection) {
  return direction === "left" || direction === "right" ? element.offsetWidth : element.offsetHeight;
}

function getBaseSwipeThreshold(element: HTMLElement, direction: SwipeDirection) {
  return Math.max(getBaseSwipeSize(element, direction) * 0.5, MIN_SWIPE_THRESHOLD);
}

function shouldIgnoreSwipeForTextSelection(root: Element) {
  const active = document.activeElement;
  if (
    active &&
    contains(root, active) &&
    (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)
  ) {
    const { selectionStart, selectionEnd } = active;
    if (selectionStart != null && selectionEnd != null && selectionStart < selectionEnd)
      return true;
  }
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed) return false;
  return (
    selection.containsNode(root, true) ||
    selectedElements(selection).some((element) => contains(root, element))
  );
}

/**
 * Arbitrates a touchmove between the drawer swipe and a cross-axis gesture. Returns `true` when the move is left
 * alone: the cross axis won the gesture, or neither axis passed the slop yet.
 */
function shouldYieldTouchMove(
  touchState: TouchScrollState,
  event: TouchEvent,
  touch: Touch,
  isVertical: boolean,
) {
  if (touchState.preserveNativeCrossAxisScroll) return true;
  if (
    touchState.drawerAxisAttributed ||
    touchState.allowSwipe === true ||
    !touchState.hasCrossAxisGestureTarget
  ) {
    return false;
  }
  // The browser has already committed the gesture to a native scroll.
  if (!event.cancelable) {
    touchState.preserveNativeCrossAxisScroll = true;
    return true;
  }
  const drawerAxisDelta = isVertical
    ? touch.clientY - touchState.startY
    : touch.clientX - touchState.startX;
  const crossAxisDelta = isVertical
    ? touch.clientX - touchState.startX
    : touch.clientY - touchState.startY;
  if (
    Math.abs(crossAxisDelta) >= AXIS_LOCK_SLOP &&
    Math.abs(crossAxisDelta) > Math.abs(drawerAxisDelta) + AXIS_LOCK_BIAS
  ) {
    touchState.preserveNativeCrossAxisScroll = true;
    return true;
  }
  if (Math.abs(drawerAxisDelta) >= AXIS_LOCK_SLOP) {
    touchState.drawerAxisAttributed = true;
    return false;
  }
  return true;
}

function getScrollMetrics(scrollTarget: Element, axis: ScrollAxis) {
  if (axis === "vertical") {
    return {
      offset: scrollTarget.scrollTop,
      max: Math.max(0, scrollTarget.scrollHeight - scrollTarget.clientHeight),
    };
  }
  return {
    offset: scrollTarget.scrollLeft,
    max: Math.max(0, scrollTarget.scrollWidth - scrollTarget.clientWidth),
  };
}

function hasScrollableContentOnAxis(scrollTarget: Element, axis: ScrollAxis) {
  return getScrollMetrics(scrollTarget, axis).max > 0;
}

function shouldDismissFromStartEdge(direction: SwipeDirection, axis: ScrollAxis) {
  return axis === "vertical" ? direction === "down" : direction === "right";
}

function isAtSwipeStartEdge(scrollTarget: Element, axis: ScrollAxis, direction: SwipeDirection) {
  const { offset, max } = getScrollMetrics(scrollTarget, axis);
  return shouldDismissFromStartEdge(direction, axis) ? offset <= 0 : offset >= max;
}

function canSwipeFromScrollEdgeOnMove(
  scrollTarget: Element,
  axis: ScrollAxis,
  direction: SwipeDirection,
  delta: number,
) {
  const fromStartEdge = shouldDismissFromStartEdge(direction, axis);
  const movingTowardDismiss = fromStartEdge ? delta > 0 : delta < 0;
  if (!movingTowardDismiss) return false;
  return isAtSwipeStartEdge(scrollTarget, axis, direction);
}
</script>

<template>
  <div
    ref="element"
    role="presentation"
    :style="style"
    v-bind="stateAttributes"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerEnd"
    @pointercancel="onPointerEnd"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
    @touchcancel.passive="onTouchEnd"
  >
    <slot />
  </div>
</template>
