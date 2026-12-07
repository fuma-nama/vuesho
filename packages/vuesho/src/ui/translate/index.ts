import { inject } from "vue";
import { lookup, REGEX_VAR, TranslationsKey, type TranslationValues } from "./context";

export { default as T } from "./T.vue";
export { default as TranslationProvider } from "./TranslationProvider.vue";

interface TranslationsOptions {
  /** Additional context for every call of `t()`. */
  note?: string;
}

export interface TranslateFunction {
  /** The translations it reads, as they are at the time of reading. */
  readonly translations: TranslationValues;
  (
    text: string,
    opts?: {
      /**
       * Adds more context to `text`.
       *
       * @example "The aria-label of close dialog button"
       */
      note?: string;
      variables?: Record<string, string>;
    },
  ): string;
}

/**
 * Returns the translation function. It reads the translations when called, so call it while rendering or in a computed.
 */
export function useTranslations({
  note: defaultNote,
}: TranslationsOptions = {}): TranslateFunction {
  const translations = inject(TranslationsKey, undefined);

  const translate = (
    rawText: string,
    { note, variables }: Parameters<TranslateFunction>[1] = {},
  ) => {
    let text = lookup(translations?.value, rawText, [defaultNote, note]);
    if (variables) {
      text = text.replaceAll(REGEX_VAR, (m, name: string) => {
        if (m[0] === "\\") return m.slice(1);
        if (name in variables) return variables[name]!;
        return m;
      });
    }
    return text;
  };
  return Object.defineProperty(translate, "translations", {
    get: () => translations?.value ?? {},
  }) as TranslateFunction;
}
