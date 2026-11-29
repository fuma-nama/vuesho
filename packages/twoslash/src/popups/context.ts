import { reactive } from "vue";

/**
 * Vuesho's popups of Twoslash, for triggers in the HTML of the code. Listeners on the document open the popup of a
 * trigger as each `Popup` of `../ui/popup` opens its own, with its delays, and one popup is open at a time.
 */

/** A popover of the page, and the trigger it shows the popup of. */
export interface PopupSlot {
  trigger?: HTMLElement;
  html: string;
  open: boolean;
}

export interface PopupState {
  /** The block that renders the popovers: the first one mounted. */
  leader?: symbol;
  /** Two popovers, so the popup that closes animates out while the next one animates in. */
  slots: PopupSlot[];
}

let state: PopupState | undefined;

/** The popovers of the page, which the first block mounted in the browser creates. */
export function getPopupState(): PopupState {
  return (state ??= reactive({
    slots: [
      { html: "", open: false },
      { html: "", open: false },
    ],
  }));
}

const contents = new Map<string, string>();
const blocks = new Map<symbol, string>();

const openDelay = 200;
const closeDelay = 100;
/** The next popup to open closes this one. */
let opening: HTMLElement | undefined;
const timers = new WeakMap<HTMLElement, { open?: number; close?: number }>();

function getTimers(trigger: HTMLElement) {
  let value = timers.get(trigger);
  if (!value) {
    value = {};
    timers.set(trigger, value);
  }

  return value;
}

/** The popover that closed last may still animate out, so the other one is reused first. */
const closedAt = new WeakMap<PopupSlot, number>();

function show(trigger: HTMLElement) {
  const html = contents.get(trigger.id);
  if (html === undefined) return;

  const { slots } = getPopupState();
  // The slot of the trigger, or else the closed one that closed first, or else the first.
  let slot = slots.find((each) => each.trigger === trigger);
  if (!slot) {
    for (const each of slots) {
      if (each.open) continue;
      if (!slot || (closedAt.get(each) ?? 0) < (closedAt.get(slot) ?? 0)) slot = each;
    }
  }

  Object.assign(slot ?? slots[0]!, { trigger, html, open: true });
}

export function hide(trigger: HTMLElement) {
  for (const slot of getPopupState().slots) {
    if (slot.trigger !== trigger || !slot.open) continue;

    slot.open = false;
    closedAt.set(slot, performance.now());
  }
}

export function openPopupOnHover(trigger: HTMLElement, e: PointerEvent) {
  if (e.pointerType === "touch") return;

  const timer = getTimers(trigger);
  if (timer.close) clearTimeout(timer.close);

  const openPopup = () => {
    if (opening) hide(opening);
    opening = trigger;
    show(trigger);
  };

  if (opening) {
    openPopup();
    return;
  }

  timer.open = window.setTimeout(openPopup, openDelay);
}

export function closePopupOnLeave(trigger: HTMLElement, e: PointerEvent) {
  if (e.pointerType === "touch") return;

  const timer = getTimers(trigger);
  if (timer.open) clearTimeout(timer.open);

  timer.close = window.setTimeout(() => {
    hide(trigger);
    opening = undefined;
  }, closeDelay);
}

/** The trigger of a popup that an event's target is in. */
function findTrigger(target: EventTarget | null) {
  const trigger =
    target instanceof Element ? target.closest<HTMLElement>("button.twoslash-hover") : null;
  return trigger && contents.has(trigger.id) ? trigger : undefined;
}

function onPointerOver(e: PointerEvent) {
  const trigger = findTrigger(e.target);
  if (trigger && !trigger.contains(e.relatedTarget as Node | null)) openPopupOnHover(trigger, e);
}

function onPointerOut(e: PointerEvent) {
  const trigger = findTrigger(e.target);
  if (trigger && !trigger.contains(e.relatedTarget as Node | null)) closePopupOnLeave(trigger, e);
}

/** A click toggles the popup of a trigger, as the trigger of a popover does. */
function onClick(e: MouseEvent) {
  const trigger = findTrigger(e.target);
  if (!trigger) return;

  const isOpen = getPopupState().slots.some((slot) => slot.trigger === trigger && slot.open);
  if (isOpen) hide(trigger);
  else show(trigger);
}

/** The trigger of the popup `i` has the id `${id}-${i}`. */
export function register(block: symbol, id: string, popups: string[]) {
  if (blocks.size === 0) {
    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("click", onClick);
  }

  blocks.set(block, id);
  popups.forEach((html, i) => contents.set(`${id}-${i}`, html));
  getPopupState().leader ??= block;
}

export function unregister(block: symbol) {
  const id = blocks.get(block);
  blocks.delete(block);
  // The popups of the block go, unless another block has the same code.
  let shared = false;
  for (const other of blocks.values()) {
    if (other !== id) continue;
    shared = true;
    break;
  }

  if (!shared) {
    for (const key of contents.keys()) {
      if (key.startsWith(`${id}-`)) contents.delete(key);
    }
  }

  const state = getPopupState();
  for (const slot of state.slots) {
    if (slot.trigger && !contents.has(slot.trigger.id)) slot.open = false;
  }
  if (state.leader === block) state.leader = blocks.keys().next().value;

  if (blocks.size === 0) {
    document.removeEventListener("pointerover", onPointerOver);
    document.removeEventListener("pointerout", onPointerOut);
    document.removeEventListener("click", onClick);
  }
}
