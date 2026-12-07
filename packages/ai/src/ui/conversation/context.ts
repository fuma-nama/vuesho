import { inject, type InjectionKey } from "vue";

export interface Scroll {
  follow: boolean;
  mounted: boolean;
  ownScrollTop?: number;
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

export function isAtEnd(scroller: HTMLElement, state: Scroll) {
  const gliding = state.frame !== undefined;
  return gliding || endOf(scroller) - scroller.scrollTop < 8;
}

export function jump(scroller: HTMLElement, state: Scroll, top: number = endOf(scroller)) {
  scroller.scrollTop = top;
  state.ownScrollTop = scroller.scrollTop;
}

export function stop(state: Scroll) {
  if (state.frame !== undefined) cancelAnimationFrame(state.frame);
  state.frame = undefined;
}

let reducedMotion: MediaQueryList | undefined;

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
