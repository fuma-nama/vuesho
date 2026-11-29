// The Drawer of Base UI (`@base-ui/react/drawer`). The parts are named like `Drawer.*` of Base UI, so import the module
// as a namespace (`import * as Drawer from ".../primitives/drawer"`).
//
// Reka UI 2.11 has a Drawer, but it can't carry the classes of the source: its presence waits for CSS animations, while
// the source transitions from `data-starting-style` to `data-ending-style`; its overlay never gets the swipe progress
// that the source's backdrop fades with; it writes `data-state` instead of those states; and it has no detached trigger
// (`handle`).
//
// It covers what Fumadocs UI uses: a root with a detached handle that closes it and a swipe direction, the trigger,
// portal, backdrop, viewport, popup, content, title and close, with the state attributes, swipe variables, focus trap,
// dismissal, scroll lock and swipe of Base UI. It doesn't cover snap points, nested drawers, `Drawer.Provider` and
// `Indent`, `SwipeArea`, `Description`, `VirtualKeyboardProvider`, a controlled `open`, payloads, `keepMounted`, the
// heights of the popup and the duration a swipe release gives the popup's transition.
export { default as Root } from "./DrawerRoot.vue";
export { default as Trigger } from "./DrawerTrigger.vue";
export { default as Portal } from "./DrawerPortal.vue";
export { default as Backdrop } from "./DrawerBackdrop.vue";
export { default as Viewport } from "./DrawerViewport.vue";
export { default as Popup } from "./DrawerPopup.vue";
export { default as Content } from "./DrawerContent.vue";
export { default as Title } from "./DrawerTitle.vue";
export { default as Close } from "./DrawerClose.vue";
export {
  createHandle,
  DrawerHandle as Handle,
  type DrawerRootProps as RootProps,
  type DrawerTitleProps as TitleProps,
  type DrawerTriggerProps as TriggerProps,
  type SwipeDirection,
} from "./context";
