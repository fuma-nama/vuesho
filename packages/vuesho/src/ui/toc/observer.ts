import {
  computed,
  inject,
  shallowRef,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from "vue";
import type { TOCItemInfo, TOCItemType } from "./index";

export const ObserverKey: InjectionKey<ComputedRef<Observer>> = Symbol.for("fd-toc-observer");
export const ScrollKey: InjectionKey<Readonly<Ref<HTMLElement | null | undefined>>> =
  Symbol.for("fd-toc-scroll");

export function useObserver(): ComputedRef<Observer> {
  const observer = inject(ObserverKey, null);
  if (!observer) throw new Error(`Component must be used under the <AnchorProvider /> component.`);
  return observer;
}

/** Reads a value of the observer and follows its changes, since the observer keeps its state in refs. */
export function useObserverValue<T>(get: (observer: Observer) => T): ComputedRef<T> {
  const observer = useObserver();
  return computed(() => get(observer.value));
}

export function getItemId(url: string) {
  if (url.startsWith("#")) return url.slice(1);
  return null;
}

const VISIBLE_RATIO = 0.9;

export class Observer {
  /**
   * The state is in a ref so that `useObserverValue()` follows it. The constructor never reads it: an observer is
   * created in a `computed`, which would track the state and create another observer at its first change.
   */
  private readonly state: ShallowRef<{
    items: TOCItemInfo[];
    activeAnchors: string[];
    activeAnchor: string | undefined;
  }>;
  private observer: IntersectionObserver | null = null;
  private visible = new Set<string>();

  constructor(
    toc: TOCItemType[],
    readonly single: boolean,
  ) {
    const items: TOCItemInfo[] = [];
    for (const item of toc) {
      const id = getItemId(item.url);
      if (id) items.push({ id, active: false, fallback: false, t: 0, original: item });
    }
    this.state = shallowRef({ items, activeAnchors: [], activeAnchor: undefined });
  }

  get items(): TOCItemInfo[] {
    return this.state.value.items;
  }

  get activeAnchors(): string[] {
    return this.state.value.activeAnchors;
  }

  /** The id of the current item: the last active one while it is in view, or else the first one in view. */
  get activeAnchor(): string | undefined {
    return this.state.value.activeAnchor;
  }

  private setActiveAnchor(id: string | undefined) {
    this.state.value = { ...this.state.value, activeAnchor: id };
  }

  select(id: string) {
    this.setActiveAnchor(id);
    this.update();
  }

  watch() {
    if (this.observer) return;

    this.observer = new IntersectionObserver(this.callback.bind(this), {
      threshold: VISIBLE_RATIO,
    });
    for (const item of this.items) {
      const element = document.getElementById(item.id);
      if (!element) continue;
      this.observer.observe(element);
    }
  }

  unwatch() {
    this.observer?.disconnect();
    this.observer = null;
    this.visible.clear();
  }

  private callback(entries: IntersectionObserverEntry[]) {
    for (const entry of entries) {
      if (entry.intersectionRatio >= VISIBLE_RATIO) this.visible.add(entry.target.id);
      else this.visible.delete(entry.target.id);
    }

    if (this.activeAnchor === undefined || !this.visible.has(this.activeAnchor)) {
      this.setActiveAnchor(
        this.items.find((item) => this.visible.has(item.id))?.id ??
          this.findAbove(entries[0]!.rootBounds),
      );
    }
    this.update();
  }

  /**
   * Measure the last heading above the view, when no heading is in view.
   *
   * Headings can pass the view without intersecting it, so this cannot be tracked from entries.
   */
  private findAbove(root: DOMRectReadOnly | null): string | undefined {
    if (!root) return;
    // A heading is either entirely above or entirely below the visible area, which contains the center of the viewport.
    const center = (root.top + root.bottom) / 2;
    let id: string | undefined;

    for (const item of this.items) {
      const rect = document.getElementById(item.id)?.getBoundingClientRect();
      if (!rect || rect.height === 0) continue;
      if (rect.top >= center) break;
      id = item.id;
    }
    return id;
  }

  private update() {
    const activeAnchors: string[] = [];
    const t = Date.now();
    const items = this.items.map((item) => {
      const active =
        this.single || this.visible.size === 0
          ? item.id === this.activeAnchor
          : this.visible.has(item.id);
      const fallback = active && !this.visible.has(item.id);
      if (active) activeAnchors.push(item.id);
      return item.active === active && item.fallback === fallback
        ? item
        : { ...item, active, fallback, t };
    });
    this.state.value = { ...this.state.value, items, activeAnchors };
  }
}
