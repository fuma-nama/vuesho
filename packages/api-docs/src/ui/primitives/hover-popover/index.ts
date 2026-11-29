// The popover of Base UI with `openOnHover`, `delay` and `closeDelay` of its trigger, which Reka UI lacks: its popover
// toggles on a click only (`PopoverTrigger` handles `click` only), and its hover card opens on hover and focus only,
// without a click (`HoverCardTrigger` handles `pointerenter`, `pointerleave`, `focus` and `blur`). So Reka's popover
// holds the click, and timers the hover. Import the module as a namespace, like `HoverPopover.Root`, and render
// `PopoverPortal` of Reka UI between the trigger and the content.
export { default as Root } from "./HoverPopoverRoot.vue";
export { default as Trigger } from "./HoverPopoverTrigger.vue";
export { default as Content } from "./HoverPopoverContent.vue";
