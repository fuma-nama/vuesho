import { reactive } from "vue";

export interface PopupSlot {
  trigger?: HTMLElement;
  html: string;
  open: boolean;
}

export interface PopupState {
  renderingBlock?: symbol;
  /** Two popovers, so the popup that closes animates out while the next one animates in. */
  slots: PopupSlot[];
}

let state: PopupState | undefined;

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
let hoverOpened: HTMLElement | undefined;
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

function pickSlot(slots: PopupSlot[], trigger: HTMLElement): PopupSlot {
  const own = slots.find((slot) => slot.trigger === trigger);
  if (own) return own;

  let earliestClosed: PopupSlot | undefined;
  for (const slot of slots) {
    if (slot.open) continue;
    if (!earliestClosed || (closedAt.get(slot) ?? 0) < (closedAt.get(earliestClosed) ?? 0)) {
      earliestClosed = slot;
    }
  }

  return earliestClosed ?? slots[0]!;
}

function show(trigger: HTMLElement) {
  const html = contents.get(trigger.id);
  if (html === undefined) return;

  const { slots } = getPopupState();
  Object.assign(pickSlot(slots, trigger), { trigger, html, open: true });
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
    if (hoverOpened) hide(hoverOpened);
    hoverOpened = trigger;
    show(trigger);
  };

  if (hoverOpened) {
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
    hoverOpened = undefined;
  }, closeDelay);
}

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

function onClick(e: MouseEvent) {
  const trigger = findTrigger(e.target);
  if (!trigger) return;

  const isOpen = getPopupState().slots.some((slot) => slot.trigger === trigger && slot.open);
  if (isOpen) hide(trigger);
  else show(trigger);
}

export function register(block: symbol, id: string, popups: string[]) {
  if (blocks.size === 0) {
    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("click", onClick);
  }

  blocks.set(block, id);
  popups.forEach((html, i) => contents.set(`${id}-${i}`, html));
  getPopupState().renderingBlock ??= block;
}

export function unregister(block: symbol) {
  const id = blocks.get(block);
  blocks.delete(block);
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
  if (state.renderingBlock === block) state.renderingBlock = blocks.keys().next().value;

  if (blocks.size === 0) {
    document.removeEventListener("pointerover", onPointerOver);
    document.removeEventListener("pointerout", onPointerOut);
    document.removeEventListener("click", onClick);
  }
}
