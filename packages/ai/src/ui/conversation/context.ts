import { inject, type InjectionKey } from "vue";

export interface Scroll {
  follow: boolean;
  /** turns mounted after it are newly asked */
  ready: boolean;
  /** where the conversation last scrolled itself, to tell its scrolls from the reader's */
  set?: number;
  lastTop: number;
  frame?: number;
}

export const ConversationKey: InjectionKey<{ pin: () => void }> =
  Symbol.for("fd-ai-chat-conversation");

export function useConversation() {
  return inject(ConversationKey)!;
}

function endOf(scroller: HTMLElement) {
  return scroller.scrollHeight - scroller.clientHeight;
}

/** gliding counts as being at the end */
export function isAtEnd(scroller: HTMLElement, state: Scroll) {
  return state.frame !== undefined || endOf(scroller) - scroller.scrollTop < 8;
}

export function jump(scroller: HTMLElement, state: Scroll, top: number = endOf(scroller)) {
  scroller.scrollTop = top;
  state.set = scroller.scrollTop;
}

export function stop(state: Scroll) {
  if (state.frame !== undefined) cancelAnimationFrame(state.frame);
  state.frame = undefined;
}

let reducedMotion: MediaQueryList | undefined;

/** eases to the end, which may move while gliding */
export function glide(scroller: HTMLElement, state: Scroll) {
  stop(state);
  const from = scroller.scrollTop;
  const distance = Math.abs(endOf(scroller) - from);
  reducedMotion ??= matchMedia("(prefers-reduced-motion: reduce)");
  if (distance < 2 || reducedMotion.matches) {
    jump(scroller, state, endOf(scroller));
    return;
  }

  const duration = Math.min(640, Math.max(320, distance / 2));
  // a frame's timestamp can predate this call, the clock starts on the first frame
  let start: number | undefined;
  const step = (now: number) => {
    start ??= now;
    const progress = Math.min(1, (now - start) / duration);
    jump(scroller, state, from + (endOf(scroller) - from) * (1 - (1 - progress) ** 5));
    state.frame = progress < 1 ? requestAnimationFrame(step) : undefined;
  };
  state.frame = requestAnimationFrame(step);
}
