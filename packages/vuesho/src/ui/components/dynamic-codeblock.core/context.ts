import type { FunctionalComponent, InjectionKey, Ref, VNodeChild } from "vue";
import type { Highlighter } from "vuesho/highlight";
import type { CodeBlockProps } from "../codeblock";

export const PropsKey: InjectionKey<Readonly<Ref<CodeBlockProps | undefined>>> = Symbol.for(
  "fd-dynamic-codeblock-props",
);

/** The slots of the code block. In the source, they are `title`, `icon` and `Actions` of the `codeblock` prop. */
export interface CodeBlockSlots {
  title?: () => VNodeChild;
  icon?: () => VNodeChild;
  /** Replaces the wrapper of the copy button, which it receives as `children`, with its class. */
  actions?: (props: { class: string; children: FunctionalComponent }) => VNodeChild;
}

export const SlotsKey: InjectionKey<Readonly<CodeBlockSlots>> = Symbol.for(
  "fd-dynamic-codeblock-slots",
);

const languages = new WeakMap<Highlighter, Map<string, Promise<void>>>();
/** The promises of `languages` that have resolved. React's `use()` reads this from the promise itself. */
const loaded = new WeakSet<Promise<void>>();

export function loadLanguage(
  highlighter: Highlighter & Required<Pick<Highlighter, "loadLanguage">>,
  lang: string,
): Promise<void> | true {
  let loading = languages.get(highlighter);
  if (!loading) languages.set(highlighter, (loading = new Map()));
  let promise = loading.get(lang);
  if (!promise) {
    const created = highlighter.loadLanguage(lang);
    loading.set(lang, (promise = created));
    created.then(
      () => loaded.add(created),
      () => {},
    );
  }

  return loaded.has(promise) || promise;
}
