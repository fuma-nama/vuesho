// A port of the Drawer of Base UI (`@base-ui/react/drawer`). The Drawer of Reka UI 2.11 can't carry the classes of the
// source: its presence waits for CSS animations, its overlay never gets the swipe progress, and it has no detached
// trigger.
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
